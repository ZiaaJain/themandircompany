/* =====================================================
   products.js  —  shared by every page of The Mandir Company
   Loads the product list from Google Sheets (via Apps Script)
   and exposes the same `products` object the pages already use:
       products[id] = { name, price, desc, img, ... }
   ===================================================== */

// The Apps Script web app that holds the "Products" sheet
// (the "Product 2.0" deployment of the Mandir Company Website script).
var MC_API_URL = "https://script.google.com/macros/s/AKfycbx-mBcVy3iIOBVktnOucjwsiPDP-zqQca_XoTEpU1wJvHc9q3rwMpGEzSw45vGdUnql5A/exec";

// Cloudflare Turnstile SITE key (public, safe to keep here).
// Used by the shopper bot check (botcheck.js) and the admin login.
var MC_TURNSTILE_SITE_KEY = "0x4AAAAAAGYjllV5bb2zhyj7";

var MC_CACHE_KEY = "mc_products_cache_v1";
var MC_PASS_KEY = "mc_visitor_pass";

// Safety net: only used if Google can't be reached AND nothing is cached.
var MC_DEFAULT_PRODUCTS = [
  {id:8,  name:"Elephant Akhand Diya", price:850, priceNote:"", desc:"Pure German silver elephant akhand diya with antique finish.", img:"https://i.ibb.co/0pFS1Fpg/PHOTO-2025-12-10-15-38-30.jpg", bestseller:true, featured:true, visible:true, category:"Pooja Essentials"},
  {id:17, name:"Radha Krishna Tilak Set", price:850, priceNote:"", desc:"Peacock feather flute tilak stick with roli chawal chopra.", img:"https://i.ibb.co/RkXvv9jp/PHOTO-2025-12-02-12-46-20.jpg", bestseller:true, featured:true, visible:true, category:"Pooja Essentials"},
  {id:22, name:"Agate Stone & Marble Ganesha Stand", price:350, priceNote:"", desc:"Ganesha figurines on agate stone and marble base.", img:"images/ganesha_marble_agate.jpeg", bestseller:true, featured:true, visible:true, category:"Home Decor"},
  {id:24, name:"Polyresin Buddha with Marble Base", price:599, priceNote:"", desc:"Polyresin Buddha with marble diya base.", img:"https://i.ibb.co/PzJgQngQ/dd48ad4f-1bd5-44b4-8499-6e6af3eed058.jpg", bestseller:true, featured:false, visible:true, category:"Home Decor"},
  {id:35, name:"Evil Eye Roli Chawal", price:250, priceNote:"each", desc:"Evil eye themed Roli Chawal container set for traditional rituals.", img:"images/evileye.rolichawal", bestseller:true, featured:false, visible:true, category:"Pooja Essentials"},
  {id:36, name:"Hand Fan", price:250, priceNote:"", desc:"Decorative traditional hand fan (Pankha) for deity service.", img:"images/fan", bestseller:true, featured:false, visible:true, category:"Pooja Essentials"},
  {id:38, name:"Om Shubh Labh", price:699, priceNote:"", desc:"Auspicious Om and Shubh Labh door hanging / altar decor.", img:"images/omshubhlabh", bestseller:true, featured:false, visible:true, category:"Festivals"},
  {id:39, name:"Pink Toran", price:3500, priceNote:"", desc:"Handmade pink entrance toran for a welcoming, blessed vibe.", img:"images/pinktoran", bestseller:true, featured:false, visible:true, category:"Festivals"},
  {id:40, name:"Elegant Lotus Toran", price:2550, priceNote:"", desc:"Exquisitely crafted lotus-themed door hanging.", img:"images/elegant.lotus.toran", bestseller:true, featured:false, visible:true, category:"Festivals"},
  {id:41, name:"German Silver Thali Set", price:2500, priceNote:"", desc:"Complete German silver pooja thali set.", img:"images/german.silver.thali.set", bestseller:true, featured:true, visible:true, category:"Pooja Essentials"},
  {id:42, name:"Temple Design Shubh Labh", price:450, priceNote:"", desc:"Traditional temple-inspired Shubh Labh wall hanging.", img:"images/temple.design.shubh.labh.", bestseller:true, featured:false, visible:true, category:"Festivals"},
  {id:43, name:"Studded Torans", price:2550, priceNote:"", desc:"Decorated door toran embellished with stone work.", img:"images/studded.torans", bestseller:true, featured:false, visible:true, category:"Festivals"}
];

var products = {};     // keyed by id  (what every page already uses)
var productList = [];  // same items, in display order

// Escape text before putting it into HTML
function mcEsc(v) {
  return String(v == null ? "" : v)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#039;");
}

// 3500 -> "₹3,500"   (+ optional note, e.g. "₹250 each")
function mcFormatPrice(price, note) {
  var n = Number(price) || 0;
  return "₹" + n.toLocaleString("en-IN") + (note ? " " + note : "");
}

function mcApply(list) {
  products = {};
  productList = [];
  (list || []).forEach(function (p) {
    if (p.visible === false) return;
    var item = {
      id: String(p.id),
      name: p.name,
      price: mcFormatPrice(p.price, p.priceNote),
      priceNum: Number(p.price) || 0,
      desc: p.desc || "",
      img: p.img || "",
      category: (p.category || "").trim(),
      bestseller: p.bestseller === true,
      featured: p.featured === true
    };
    products[item.id] = item;
    productList.push(item);
  });
}

/*
  loadProducts(callback)
  callback(final) is called:
    - once immediately if saved products exist on this device (final = false)
    - once more when fresh data has arrived or loading failed (final = true)
  Pages must therefore be able to render more than once.
*/
function loadProducts(onReady) {
  var cached = null;
  try { cached = JSON.parse(localStorage.getItem(MC_CACHE_KEY)); } catch (e) {}

  if (Array.isArray(cached)) {
    mcApply(cached);
  }
  onReady(false);

  var done = false;
  var hadCache = Array.isArray(cached);
  var timer;

  function finish(data) {
    if (done) return;
    done = true;
    clearTimeout(timer);

    // The server wants the shopper to pass the bot check first
    if (data && !Array.isArray(data) && data.error === "verify") {
      try { localStorage.removeItem(MC_PASS_KEY); } catch (e) {}
      if (window.mcNeedVerify && window.mcNeedVerify() === true) {
        return;   // the check is showing; the page reloads by itself once it is passed
      }
      data = null;   // no bot check available on this page: carry on with what we have
    }

    if (Array.isArray(data) && data.every(function (p) { return p && p.id !== undefined; })) {
      try { localStorage.setItem(MC_CACHE_KEY, JSON.stringify(data)); } catch (e) {}
      mcApply(data);
    } else if (!hadCache) {
      mcApply(MC_DEFAULT_PRODUCTS);   // offline / script problem
    }
    onReady(true);
  }

  window.mcProductsCallback = finish;
  timer = setTimeout(function () { finish(null); }, 8000);

  var s = document.createElement("script");
  var pass = "";
  try {
    var saved = JSON.parse(localStorage.getItem(MC_PASS_KEY));
    if (saved && saved.pass) pass = saved.pass;
  } catch (e) {}
  s.src = MC_API_URL + "?action=products&callback=mcProductsCallback&pass=" +
          encodeURIComponent(pass) + "&t=" + Date.now();
  s.onerror = function () { finish(null); };
  document.head.appendChild(s);
}
