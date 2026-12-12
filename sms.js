import { showModal } from './ui.js';
import { db, auth } from './firebase.js'; 

// ==========================================
// 1. KONFIGURASI PROVIDER & HARGA SPESIFIK
// ==========================================
const PROVIDERS = {
    "herosms": { name: "HER", url: "https://hero.aam-zip.workers.dev", currency: "USD", minPrice: 0, maxPrice: 1500 },
    "smscode": { name: "COD", url: "https://sms.aam-zip.workers.dev", currency: "IDR", minPrice: 0, maxPrice: 1500, waMinPrice: 0, waMaxPrice: 5000 },
    "otpcepat": { name: "CEP", url: "https://cepat.aam-zip.workers.dev", currency: "IDR", minPrice: 0, maxPrice: 1500 },
    "smsbower": { name: "BWR", url: "https://bower.aam-zip.workers.dev", currency: "USD", minPrice: 0, maxPrice: 1500, waMinPrice: 0, waMaxPrice: 5000 } 
};

let activeProviderKey = localStorage.getItem('xurel_provider') || "herosms";
if (!PROVIDERS[activeProviderKey]) activeProviderKey = "herosms";
let BASE_URL = PROVIDERS[activeProviderKey].url;

let currentServerName = ""; 
let currentUsdRate = 16000; 
let activeCountry = localStorage.getItem('xurel_country') || "ID"; 
let activeService = localStorage.getItem('xurel_service') || "shopee"; 

let smsInitialized = false; 
let pollingInterval = null;
let timerInterval = null;
let isPolling = false;

let globalOrders = {}; 

function supportsServiceDropdown(providerKey) {
    return providerKey === 'smscode' || providerKey === 'smsbower';
}

function getFavSuffix() {
    const svcPart = (supportsServiceDropdown(activeProviderKey) && activeService === 'wa') ? '_wa' : '';
    return `${activeProviderKey}_${activeCountry}${svcPart}`;
}

function extractUrlFromText(text) {
    if (!text) return null;
    const match = String(text).match(/https?:\/\/[^\s"'<>]+/i);
    return match ? match[0] : null;
}

function escapeJsSingleQuote(str) {
    return String(str || "")
        .replace(/\\/g, '\\\\')
        .replace(/'/g, "\\'")
        .replace(/\r/g, '')
        .replace(/\n/g, '\\n');
}

let favoritePrices = JSON.parse(localStorage.getItem(`sms_fav_prices_${getFavSuffix()}`) || "[]");
let favoriteOps = JSON.parse(localStorage.getItem(`sms_fav_ops_${getFavSuffix()}`) || "[]"); 

let notifiedOtps = JSON.parse(localStorage.getItem('sms_notified_otps') || "[]"); 
let cachedPriceGroups = {}; 

// ==========================================
// STATE NAVIGASI HISTORY OTP
// ==========================================
window.orderOtpIndex = window.orderOtpIndex || {};
window.orderOtpCount = window.orderOtpCount || {}; 

window.navigateOtp = function(id, direction) {
    if (window.orderOtpIndex[id] !== undefined) {
        window.orderOtpIndex[id] += direction;
        renderSmsOrders();
    }
};

// ==========================================
// 1B. SINKRONISASI MURNI FIREBASE
// ==========================================
function attachGlobalOrderListener() {
    if (!currentServerName) return;
    const path = `OTP/${activeProviderKey}/${currentServerName}`;
    
    if (window.ordersRef) window.ordersRef.off();
    window.ordersRef = db.ref(path);
    window.ordersRef.on('value', snap => {
        globalOrders = snap.val() || {};
        renderSmsOrders(); 
    });
}

// ==========================================
// 2. SETUP AUDIO
// ==========================================
let audioCtx;
function playSimpleSound(type) {
    try {
        if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
        if (audioCtx.state === 'suspended') audioCtx.resume();

        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.connect(gain);
        gain.connect(audioCtx.destination);

        if (type === 'otp') {
            const t = audioCtx.currentTime;
            osc.type = 'square';
            osc.frequency.setValueAtTime(1567.98, t); 
            osc.frequency.setValueAtTime(2093.00, t + 0.1); 
            gain.gain.setValueAtTime(0, t); 
            gain.gain.linearRampToValueAtTime(0.3, t + 0.05); 
            gain.gain.exponentialRampToValueAtTime(0.01, t + 0.4);
            osc.start(t);
            osc.stop(t + 0.4); 
        } else if (type === 'recycled') {
            osc.type = 'sawtooth';
            osc.frequency.setValueAtTime(400, audioCtx.currentTime); 
            osc.frequency.exponentialRampToValueAtTime(800, audioCtx.currentTime + 0.2);
            gain.gain.setValueAtTime(0.05, audioCtx.currentTime); 
            osc.start();
            osc.stop(audioCtx.currentTime + 0.3); 
        }
    } catch (e) {}
}

function tryInitSms() {
    if (!smsInitialized) initSms();
}
if (document.readyState === "loading") {
    document.addEventListener('DOMContentLoaded', tryInitSms);
} else {
    tryInitSms();
}

async function updateUsdRate() {
    const today = new Date().toDateString();
    const cachedRate = localStorage.getItem('usd_to_idr_rate');
    const cachedDate = localStorage.getItem('usd_to_idr_date');

    if (cachedRate && cachedDate === today) {
        currentUsdRate = parseFloat(cachedRate);
        return;
    }
    try {
        const res = await fetch('https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/usd.json');
        const data = await res.json();
        currentUsdRate = data.usd.idr;
        localStorage.setItem('usd_to_idr_rate', currentUsdRate);
        localStorage.setItem('usd_to_idr_date', today);
    } catch (e) {
        currentUsdRate = 16000; 
    }
}

function formatDisplayPrice(price, currency) {
    if (currency === "USD") return `$${price}`; 
    return `Rp ${parseInt(price || 0).toLocaleString('id-ID')}`; 
}

function cleanOpName(name) {
    if (!name || name === "any") return "ANY (ACAK)";
    return String(name).toUpperCase().replace(" OOREDOO", "").trim();
}

// ==========================================
// KONTROL LAYANAN & NEGARA KHUSUS
// ==========================================
export function updateServiceDropdown() {
    const serviceSelect = document.getElementById('sms-service');
    if (!serviceSelect) return;

    if (supportsServiceDropdown(activeProviderKey)) {
        serviceSelect.style.display = 'inline-block';
        serviceSelect.value = activeService;
    } else {
        serviceSelect.style.display = 'none';
        activeService = 'shopee';
    }
}
window.updateServiceDropdown = updateServiceDropdown;

export function changeSmsService() {
    activeService = document.getElementById('sms-service').value;
    localStorage.setItem('xurel_service', activeService);

    favoritePrices = JSON.parse(localStorage.getItem(`sms_fav_prices_${getFavSuffix()}`) || "[]");
    favoriteOps = JSON.parse(localStorage.getItem(`sms_fav_ops_${getFavSuffix()}`) || "[]");

    refreshSms();
}
window.changeSmsService = changeSmsService;

export function updateCountryDropdown() {
    const countrySelect = document.getElementById('sms-country');
    if (!countrySelect) return;
    
    let html = '';
    let allowed = ['ID'];
    
    if (activeProviderKey === 'smscode') {
        html += `<option value="ID">🇮🇩 ID</option>`;
        html += `<option value="PH">🇵🇭 PH</option>`;
        allowed.push('PH');
    } else if (activeProviderKey === 'smsbower') {
        html += `<option value="ID">🇮🇩 ID</option>`;
        html += `<option value="PH">🇵🇭 PH</option>`;
        html += `<option value="VN">🇻🇳 VN</option>`;
        allowed.push('PH', 'VN');
    } else if (activeProviderKey === 'otpcepat') {
        html += `<option value="ID">🇮🇩 ID</option>`;
        html += `<option value="VN">🇻🇳 VN</option>`;
        allowed.push('VN');
    } else {
        html += `<option value="ID">🇮🇩 ID</option>`;
    }
    
    if (!allowed.includes(activeCountry)) {
        activeCountry = 'ID';
        localStorage.setItem('xurel_country', activeCountry);
    }
    
    countrySelect.innerHTML = html;
    countrySelect.value = activeCountry;
}
window.updateCountryDropdown = updateCountryDropdown;

export function changeSmsCountry() {
    activeCountry = document.getElementById('sms-country').value;
    localStorage.setItem('xurel_country', activeCountry);
    
    favoritePrices = JSON.parse(localStorage.getItem(`sms_fav_prices_${getFavSuffix()}`) || "[]");
    favoriteOps = JSON.parse(localStorage.getItem(`sms_fav_ops_${getFavSuffix()}`) || "[]");
    
    refreshSms();
}
window.changeSmsCountry = changeSmsCountry;

// ==========================================
// 4. INISIALISASI & KONTROL SERVER UI
// ==========================================
async function initSms() {
    smsInitialized = true;
    await updateUsdRate();

    const selectHp = document.getElementById('sms-server');
    if (!document.getElementById('sms-provider')) {
        const provSelect = document.createElement('select');
        provSelect.id = 'sms-provider';
        provSelect.className = selectHp.className;
        provSelect.style.marginRight = "10px";
        provSelect.style.fontWeight = "900";
        provSelect.style.color = "var(--fb-blue)";
        provSelect.onchange = changeSmsProvider;
        provSelect.innerHTML = Object.keys(PROVIDERS).map(k => `<option value="${k}">${PROVIDERS[k].name}</option>`).join('');
        provSelect.value = activeProviderKey;
        selectHp.parentNode.insertBefore(provSelect, selectHp);
    }

    const elBal = document.getElementById('sms-balance');
    if (elBal && !document.getElementById('btn-refresh-sms')) {
        const balContainer = document.createElement('div');
        balContainer.style.display = 'flex';
        balContainer.style.alignItems = 'center';
        balContainer.style.gap = '10px';

        elBal.parentNode.insertBefore(balContainer, elBal);
        
        const refreshBtn = document.createElement('button');
        refreshBtn.id = 'btn-refresh-sms';
        refreshBtn.innerHTML = '<i class="fa-solid fa-arrows-rotate"></i>';
        refreshBtn.style.background = 'none';
        refreshBtn.style.border = 'none';
        refreshBtn.style.cursor = 'pointer';
        refreshBtn.style.fontSize = '18px';
        refreshBtn.style.color = 'var(--fb-blue)';
        refreshBtn.title = 'Refresh Saldo & Harga';
        
        refreshBtn.onclick = () => {
            refreshSms();
        };

        balContainer.appendChild(refreshBtn);
        balContainer.appendChild(elBal); 
    }

    const container = document.getElementById('sms-active-orders');
    if (container && !document.getElementById('wrapper-active-orders')) {
        container.innerHTML = `
            <style>
                #wrapper-hidden-orders summary::-webkit-details-marker { display: none; }
                #wrapper-hidden-orders summary { list-style: none; }
            </style>
            <div id="wrapper-active-orders"></div>
            <details id="wrapper-hidden-orders" style="margin-top: 15px; padding: 10px; background: #f8f9fa; border-radius: 8px; border: 1px dashed #ced4da;">
                <summary style="cursor: pointer; outline: none; display: flex; align-items: center; justify-content: space-between;">
                    <span id="hidden-toggle-text" style="background:#e9ecef; padding:6px 12px; border-radius:6px; font-size: 10px; font-weight:900; color:var(--fb-muted); letter-spacing:0.5px; border: 1px solid #ddd;">SHOW</span>
                    <div style="display: flex; align-items: center; gap: 6px;">
                        <select id="sms-service" onclick="event.stopPropagation()" onchange="window.changeSmsService()" style="display:none; background:#e9ecef; padding:4px 8px; border-radius:6px; font-size: 10px; font-weight:900; color:var(--fb-green); letter-spacing:0.5px; border: 1px solid #ddd; outline:none; cursor:pointer;">
                            <option value="shopee">Shopee</option>
                            <option value="wa">WhatsApp</option>
                        </select>
                        <select id="sms-country" onclick="event.stopPropagation()" onchange="window.changeSmsCountry()" style="background:#e9ecef; padding:4px 8px; border-radius:6px; font-size: 10px; font-weight:900; color:var(--fb-blue); letter-spacing:0.5px; border: 1px solid #ddd; outline:none; cursor:pointer;">
                        </select>
                    </div>
                </summary>
                <div id="inner-hidden-orders" style="margin-top: 15px;"></div>
            </details>
        `;

        const detailsWrapper = document.getElementById('wrapper-hidden-orders');
        const toggleText = document.getElementById('hidden-toggle-text');
        detailsWrapper.addEventListener('toggle', function() {
            if (this.open) {
                toggleText.innerText = "HIDE";
                toggleText.style.color = "var(--fb-blue)";
                toggleText.style.borderColor = "var(--fb-blue)";
            } else {
                toggleText.innerText = "SHOW";
                toggleText.style.color = "var(--fb-muted)";
                toggleText.style.borderColor = "#ddd";
            }
        });
    }

    updateServiceDropdown();
    updateCountryDropdown();
    applySmsLock();
    await loadServersList();
    attachGlobalOrderListener(); 
    refreshSms();

    if(pollingInterval) clearInterval(pollingInterval);
    if(timerInterval) clearInterval(timerInterval);
    
    pollingInterval = setInterval(pollSms, 15000); 
    timerInterval = setInterval(updateSmsTimers, 1000);
}

export async function changeSmsProvider() {
    activeProviderKey = document.getElementById('sms-provider').value;
    BASE_URL = PROVIDERS[activeProviderKey].url;
    localStorage.setItem('xurel_provider', activeProviderKey);
    
    globalOrders = {};
    document.getElementById('wrapper-active-orders').innerHTML = ''; 
    document.getElementById('inner-hidden-orders').innerHTML = ''; 
    
    updateServiceDropdown();
    updateCountryDropdown();
    await loadServersList();
    
    favoritePrices = JSON.parse(localStorage.getItem(`sms_fav_prices_${getFavSuffix()}`) || "[]");
    favoriteOps = JSON.parse(localStorage.getItem(`sms_fav_ops_${getFavSuffix()}`) || "[]");

    attachGlobalOrderListener(); 
    refreshSms();
}
window.changeSmsProvider = changeSmsProvider;

async function loadServersList() {
    const select = document.getElementById('sms-server');
    if(!select) return;
    select.innerHTML = '<option>Memuat...</option>';
    try {
        const res = await apiCall('/api/servers');
        if(res.success && res.servers) select.innerHTML = res.servers.map(k => `<option value="${k}">${k}</option>`).join('');
        else throw new Error("Kosong");
    } catch (e) {
        const fallbackList = activeProviderKey === 'smscode' ? ["A", "B", "C", "D", "E", "X"] : ["A", "B", "C", "D", "E"];
        select.innerHTML = fallbackList.map(k => `<option value="${k}">${k}</option>`).join('');
    }
    const saved = localStorage.getItem(`xurel_hp_${activeProviderKey}`);
    currentServerName = (saved && Array.from(select.options).some(o => o.value === saved)) ? saved : select.options[0].value;
    select.value = currentServerName;
}

export function changeSmsServer() {
    currentServerName = document.getElementById('sms-server').value;
    localStorage.setItem(`xurel_hp_${activeProviderKey}`, currentServerName);
    
    globalOrders = {};
    document.getElementById('wrapper-active-orders').innerHTML = '';
    document.getElementById('inner-hidden-orders').innerHTML = ''; 
    
    attachGlobalOrderListener(); 
    refreshSms();
}
window.changeSmsServer = changeSmsServer;

export function refreshSms() {
    const refreshIcons = document.querySelectorAll('.fa-arrows-rotate, .fa-sync');
    refreshIcons.forEach(icon => {
        icon.classList.add('fa-spin');
        setTimeout(() => icon.classList.remove('fa-spin'), 1000);
    });

    const box = document.getElementById('sms-prices');
    if(box) box.innerHTML = '<div style="padding:30px; text-align:center; color:#888;">Mengambil Data...</div>';
    
    updateSmsBal(); 
    loadSmsPrices(); 
    pollSms(); 
}
window.refreshSms = refreshSms;

export function toggleSmsLock() {
    let isLocked = localStorage.getItem('sms_ui_locked') === 'true';
    localStorage.setItem('sms_ui_locked', !isLocked);
    applySmsLock();
}
window.toggleSmsLock = toggleSmsLock;

export function applySmsLock() {
    let isLocked = localStorage.getItem('sms_ui_locked') === 'true';
    let prov = document.getElementById('sms-provider');
    let srv = document.getElementById('sms-server');
    let countrySelect = document.getElementById('sms-country');
    let serviceSelect = document.getElementById('sms-service');
    
    if(prov) prov.disabled = isLocked;
    if(srv) srv.disabled = isLocked;
    if(countrySelect) countrySelect.disabled = isLocked;
    if(serviceSelect) serviceSelect.disabled = isLocked;

    let lockIcon = document.getElementById('global-sms-lock-icon') || document.querySelector('.fa-lock, .fa-lock-open, .fa-unlock');
    if (lockIcon) {
        if (!lockIcon.id) lockIcon.id = 'global-sms-lock-icon'; 
        lockIcon.className = isLocked ? "fa-solid fa-lock" : "fa-solid fa-lock-open";
        lockIcon.style.color = isLocked ? "var(--fb-red)" : "var(--fb-muted)";
    }
}
window.applySmsLock = applySmsLock;

async function apiCall(endpoint, method = "GET", body = null) {
    const options = { 
        method, 
        headers: { 
            "Content-Type": "application/json", 
            "X-Server-Name": currentServerName 
        } 
    };
    
    if (body) {
        body.country = activeCountry;
        body.service = activeService;
        options.body = JSON.stringify(body);
    }

    const separator = endpoint.includes('?') ? '&' : '?';
    const finalEndpoint = `${endpoint}${separator}country=${activeCountry}&service=${activeService}`;

    try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 10000); 
        options.signal = controller.signal;
        const res = await fetch(`${BASE_URL}${finalEndpoint}`, options);
        clearTimeout(timeoutId); 
        const text = await res.text(); 
        try { return JSON.parse(text); } 
        catch(e) { return { success: res.ok, status: res.ok ? "success" : "failed", error: { message: text || "Format server tidak sesuai" } }; }
    } catch(err) {
        return { success: false, error: { message: "Jaringan terputus / Server Sibuk" } };
    }
}

async function updateSmsBal() {
    const json = await apiCall('/get-balance');
    const elBal = document.getElementById('sms-balance');
    if(!elBal) return;
    if(json.success && json.data) elBal.innerHTML = formatDisplayPrice(json.data.balance, PROVIDERS[activeProviderKey].currency);
    else elBal.innerText = "Offline";
}

// ==========================================
// 5. HARGA & LISTING
// ==========================================
export function toggleFavoritePrice(priceStr) {
    if (favoritePrices.includes(priceStr)) favoritePrices = favoritePrices.filter(x => x !== priceStr);
    else favoritePrices.push(priceStr);
    localStorage.setItem(`sms_fav_prices_${getFavSuffix()}`, JSON.stringify(favoritePrices));
    renderPriceGroups();
}
window.toggleFavoritePrice = toggleFavoritePrice;

export function toggleFavoriteOp(opName) {
    if (favoriteOps.includes(opName)) favoriteOps = favoriteOps.filter(x => x !== opName);
    else favoriteOps.push(opName);
    localStorage.setItem(`sms_fav_ops_${getFavSuffix()}`, JSON.stringify(favoriteOps));
    const context = document.getElementById('current-price-context');
    if (context) openProviderMenu(context.value);
}
window.toggleFavoriteOp = toggleFavoriteOp;

async function loadSmsPrices() {
    const box = document.getElementById('sms-prices');
    if(!box) return;
    const json = await apiCall('/get-prices');
    if (!json.success || !json.data || json.data.length === 0) {
        box.innerHTML = `<div style="padding:30px; text-align:center; color:var(--fb-red); font-weight:900;">Stok Kosong / Gagal Memuat</div>`;
        return;
    }
    let normalizedPrices = [];
    let cMin = PROVIDERS[activeProviderKey].minPrice;
    let cMax = PROVIDERS[activeProviderKey].maxPrice;

    if (supportsServiceDropdown(activeProviderKey) && activeService === "wa") {
        cMin = PROVIDERS[activeProviderKey].waMinPrice ?? cMin;
        cMax = PROVIDERS[activeProviderKey].waMaxPrice ?? cMax;
    }
    
    if (activeProviderKey === "smscode" || activeProviderKey === "otpcepat") {
        json.data.filter(i => i.price >= cMin && i.price <= cMax).forEach(i => normalizedPrices.push({ pid: i.id, price: i.price, opCode: i.injected_operator_id || i.operator || 'any', opName: cleanOpName(i.operator) }));
    } else if (activeProviderKey === "smsbower") {
        json.data.filter(i => {
            let idr = parseFloat(i.price) * currentUsdRate;
            return idr >= cMin && idr <= cMax;
        }).forEach(i => {
             normalizedPrices.push({ pid: i.id, price: i.price, opCode: i.injected_operator_id || 'any', opName: cleanOpName(i.operator) });
        });
    } else if (activeProviderKey === "herosms" || activeProviderKey === "hwa") {
        json.data.filter(i => { let idr = parseFloat(i.price) * currentUsdRate; return idr >= cMin && idr <= cMax; }).forEach(i => {
             normalizedPrices.push({ pid: i.id, price: i.price, opCode: 'any', opName: 'ANY (ACAK)' });
             if (i.operatorStock) {
                 let opList = Array.isArray(i.operatorStock) ? i.operatorStock : Object.keys(i.operatorStock);
                 opList.forEach(op => { normalizedPrices.push({ pid: i.id, price: i.price, opCode: op, opName: cleanOpName(op) }); });
             }
        });
    }

    if (normalizedPrices.length === 0) {
        box.innerHTML = `<div style="padding:30px; text-align:center; color:var(--fb-red); font-weight:900;">Stok di rentang harga ini kosong.</div>`;
        return;
    }

    cachedPriceGroups = {};
    normalizedPrices.forEach(p => {
        let pStr = String(p.price);
        if (!cachedPriceGroups[pStr]) cachedPriceGroups[pStr] = [];
        if (!cachedPriceGroups[pStr].some(existing => existing.opName === p.opName)) cachedPriceGroups[pStr].push(p);
    });
    renderPriceGroups();
}

export function renderPriceGroups() {
    const box = document.getElementById('sms-prices');
    if (!box) return;
    let sortedPrices = Object.keys(cachedPriceGroups).sort((a,b) => {
        let isFavA = favoritePrices.includes(a); let isFavB = favoritePrices.includes(b);
        if (isFavA && !isFavB) return -1; if (!isFavA && isFavB) return 1; return parseFloat(a) - parseFloat(b);
    });
    
    box.innerHTML = sortedPrices.map(price => {
        let isFav = favoritePrices.includes(price);
        let pinBadgeHTML = isFav ? `<span style="color: var(--fb-green); font-weight: 900; margin-left: 8px;">FAVORIT</span>` : '';
        let pinIconHTML = isFav ? `<i class="fa-solid fa-circle-check" onclick="toggleFavoritePrice('${price}')" style="color: var(--fb-green); font-size:18px; cursor:pointer; padding-left:10px;"></i>` : `<i class="fa-regular fa-circle" onclick="toggleFavoritePrice('${price}')" style="color: #bdc3c7; font-size:18px; cursor:pointer; padding-left:10px;"></i>`;
        let ops = cachedPriceGroups[price];
        
        return `<div style="display:flex; justify-content:space-between; align-items:center; padding: 15px; background: #fff; border: 1px solid #eee; border-radius: 8px; margin-bottom: 8px;">
                    <div onclick="openProviderMenu('${price}')" style="flex:1; cursor: pointer; font-weight: 900; color:var(--fb-red); display:flex; align-items:center;">
                        ${formatDisplayPrice(price, PROVIDERS[activeProviderKey].currency)}
                        <span style="color: var(--fb-muted); font-size: 10px; font-weight: 900; background: #f1f3f5; padding: 2px 6px; border-radius: 4px; margin-left: 8px;">${ops.length} Provider</span> ${pinBadgeHTML}
                    </div>${pinIconHTML}
                </div>`;
    }).join('');
}
window.renderPriceGroups = renderPriceGroups;

export function openProviderMenu(price) {
    const box = document.getElementById('sms-prices');
    if (!box || !cachedPriceGroups[price]) return;
    let ops = cachedPriceGroups[price];
    ops.sort((a, b) => {
        let isFavA = favoriteOps.includes(a.opName.toUpperCase()); let isFavB = favoriteOps.includes(b.opName.toUpperCase());
        if (isFavA && !isFavB) return -1; if (!isFavA && isFavB) return 1; return a.opName.localeCompare(b.opName);
    });
    let html = `<input type="hidden" id="current-price-context" value="${price}">`;
    html += ops.map(item => {
        let isFavOp = favoriteOps.includes(item.opName.toUpperCase());
        let pinBadgeHTML = isFavOp ? `<span style="color: var(--fb-green); font-weight: 900; margin-left: 8px;">AKTIF</span>` : '';
        let pinIconHTML = isFavOp ? `<i class="fa-solid fa-circle-check" onclick="event.stopPropagation(); toggleFavoriteOp('${item.opName.toUpperCase()}')" style="color: var(--fb-green); font-size:16px; cursor:pointer; padding-left:10px;"></i>` : `<i class="fa-regular fa-circle" onclick="event.stopPropagation(); toggleFavoriteOp('${item.opName.toUpperCase()}')" style="color: #bdc3c7; font-size:16px; cursor:pointer; padding-left:10px;"></i>`;
        return `<div class="price-item" style="display:flex; justify-content:space-between; align-items:center; margin-bottom: 8px; padding: 12px 15px; background: #fff; border: 1px solid #eee; border-radius: 8px;">
                    <div style="flex: 1; cursor: pointer; font-weight:900; color:var(--fb-text); display:flex; align-items:center;" onclick="executeBuySms('${item.pid}', ${item.price}, '${item.opName}', '${item.opCode}', '${item.country || ""}')">
                        ${item.opName.toUpperCase()} ${pinBadgeHTML}
                    </div>${pinIconHTML}
                </div>`;
    }).join('');
    html += `<div onclick="renderPriceGroups()" style="cursor:pointer; padding: 12px; background: var(--fb-blue); color: #fff; border-radius: 8px; font-weight: 900; text-align: center; margin-top: 20px;"><i class="fa-solid fa-arrow-left"></i> KEMBALI</div>`;
    box.innerHTML = html;
}
window.openProviderMenu = openProviderMenu;

// ==========================================
// 6. SISTEM RENDER KARTU (TERMASUK LAYOUT OTP)
// ==========================================
function createCardHTML(oId, phone, priceDisplay, resendState, cancelState, replaceState, otpDisplay, isDone = false, isRecycled = false, expireTime = 0, operatorName = "UNKNOWN", isHidden = false) {
    const doneStyle = isDone ? 'style="background:#e6f4ea; color:var(--fb-green); border-color:var(--fb-green);"' : 'disabled';
    
    let bColor = activeProviderKey === "herosms" ? "#8e44ad" : activeProviderKey === "smscode" ? "#95a5a6" : activeProviderKey === "smsbower" ? "#ff7b00" : "#007bff"; 
    
    const phoneColorStyle = isRecycled ? 'color: var(--fb-red);' : '';
    const recycledBadge = isRecycled ? `<span style="font-size:9px; color:#fff; background:var(--fb-red); padding:2px 5px; border-radius:4px; margin-left:8px;">DAUR ULANG</span>` : '';
    const toggleTitle = isHidden ? 'SHOW' : 'HIDE';
    const toggleColor = isHidden ? 'var(--fb-blue)' : 'var(--fb-muted)';

    return `<div class="order-card" id="order-${activeProviderKey}-${oId}" style="border: 2px solid ${bColor};">
        <div style="display:flex; justify-content:space-between; margin-bottom:15px; border-bottom:1px dashed var(--fb-border); padding-bottom:15px; align-items:center;">
            <div style="display:flex; align-items:center; gap:8px;">
                <span class="hide-btn-text" onclick="localHideSmsCard('${oId}')" style="cursor:pointer; font-size:10px; font-weight:900; color:${toggleColor}; background:#e9ecef; padding:4px 8px; border-radius:4px;">${toggleTitle}</span>
                <span style="font-size:15px; font-weight:900; color:var(--fb-text); text-transform:uppercase;">${operatorName.toUpperCase()}</span>
                <span style="font-size:13px; font-weight:900; color:var(--fb-red); font-family:monospace;">${priceDisplay}</span>
            </div>
            <div style="display:flex; align-items:center; gap:10px;">
                <span class="sms-timer" data-id="${oId}" data-expire="${expireTime}" style="font-family:monospace; font-weight:900; color:var(--fb-blue);">--:--</span>
            </div>
        </div>
        <div style="font-size:10px; color:var(--fb-muted); margin-bottom:5px; text-transform:uppercase; font-weight:900;">Nomor HP: ${recycledBadge}</div>
        <div class="phone-box" onclick="copyPhoneNumber('${phone}', 'copy-icon-${oId}')" style="font-weight: 900;">
            <span class="phone-text-span" style="${phoneColorStyle}">${phone}</span><i id="copy-icon-${oId}" class="fa-regular fa-copy" style="color: var(--fb-muted);"></i>
        </div>
        <div style="text-align: center; margin: 10px 0 15px 0; padding: 15px 0; background: #fafafa; border-radius: 8px;">
            <div style="font-size:10px; color:var(--fb-muted); font-weight:900; margin-bottom:10px;">KODE OTP</div>
            <div class="otp-container" style="min-height:50px; display:flex; flex-direction:column; align-items:center; justify-content:center; font-weight: 900; width: 100%;">
                ${otpDisplay}
            </div>
        </div>
        <div class="btn-grid-4">
            <button class="sms-btn btn-done" onclick="actSms('finish', '${oId}')" ${doneStyle} style="font-weight: 900;">✓ DONE</button>
            <button class="sms-btn btn-resend" onclick="actSms('resend', '${oId}')" ${resendState} style="font-weight: 900;">↻ RESEND</button>
            <button class="sms-btn btn-cancel" onclick="actSms('cancel', '${oId}')" ${cancelState} style="font-weight: 900;">✕ CANCEL</button>
            <button class="sms-btn btn-replace" onclick="actSms('replace', '${oId}')" ${replaceState} style="font-weight: 900;">⇄ REPLACE</button>
        </div>
    </div>`;
}

// ==========================================
// 6.5 NOTIFIKASI
// ==========================================
function showBuySuccessNotif() {
    const elBal = document.getElementById('sms-balance');
    if(!elBal) return;
    let existingNotif = document.getElementById('sms-done-notif');
    if(existingNotif) existingNotif.remove();

    elBal.style.display = 'none';
    const notif = document.createElement('div');
    notif.id = 'sms-done-notif';
    notif.innerHTML = '<i class="fa-solid fa-circle-check"></i> Done';
    notif.style.cssText = `display:inline-flex;align-items:center;gap:5px;color:#25D366;font-weight:900;font-size:14px;background:#e6f4ea;padding:4px 10px;border-radius:12px;transition:opacity 0.5s ease;`;

    elBal.parentNode.insertBefore(notif, elBal);
    setTimeout(() => {
        if(document.getElementById('sms-done-notif') === notif) {
            notif.style.opacity = '0';
            setTimeout(() => { if(document.getElementById('sms-done-notif') === notif) { notif.remove(); elBal.style.display = ''; } }, 500);
        }
    }, 3000);
}

function showOtpSuccessNotif() {
    const elBal = document.getElementById('sms-balance');
    if(!elBal) return;
    let existingNotif = document.getElementById('sms-otp-notif');
    if(existingNotif) existingNotif.remove();

    elBal.style.display = 'none';
    const notif = document.createElement('div');
    notif.id = 'sms-otp-notif';
    notif.innerHTML = '<i class="fa-solid fa-envelope-open-text"></i> Baru'; 
    notif.style.cssText = `display:inline-flex;align-items:center;gap:5px;color:#007bff;font-weight:900;font-size:14px;background:#cce5ff;padding:4px 10px;border-radius:12px;transition:opacity 0.5s ease;`;

    elBal.parentNode.insertBefore(notif, elBal);
    setTimeout(() => {
        if(document.getElementById('sms-otp-notif') === notif) {
            notif.style.opacity = '0';
            setTimeout(() => { if(document.getElementById('sms-otp-notif') === notif) { notif.remove(); elBal.style.display = ''; } }, 500);
        }
    }, 3000);
}

// ==========================================
// 7. RENDER LOGIC UTAMA SINKRONISASI FIREBASE
// ==========================================
export async function executeBuySms(pid, price, name, operator, countryRank = "") {
    const pText = formatDisplayPrice(price, PROVIDERS[activeProviderKey].currency);
    if(!await showModal("Konfirmasi", `Beli nomor untuk ${name.toUpperCase()} seharga ${pText.replace(/<[^>]*>?/gm, '')}?`, "confirm")) return;

    let payload = (activeProviderKey === "smscode") ? 
        { type: "product", product_id: parseInt(pid), price: Number(price), operator: name } : 
        { product_id: String(pid), price: price, operator: operator };

    const j = await apiCall('/create-order', 'POST', payload);
    if(j.success && j.data) {
        localStorage.setItem(`pid_${activeProviderKey}_${j.data.orders[0].id}`, pid);
        localStorage.setItem(`price_${activeProviderKey}_${j.data.orders[0].id}`, price);
        
        const savedOp = (activeProviderKey === "smscode") ? name : operator;
        if (savedOp) localStorage.setItem(`op_${activeProviderKey}_${j.data.orders[0].id}`, savedOp);
        
        if(j.data.orders[0].is_recycled) playSimpleSound('recycled');
        showBuySuccessNotif(); 

        pollSms(); updateSmsBal();
        window.scrollTo({ top: 0, behavior: 'smooth' });
    } else {
        showModal("Gagal", j.error?.message || "Stok Sedang Kosong.", "alert");
    }
}
window.executeBuySms = executeBuySms;

async function pollSms() {
    if (isPolling) return;
    isPolling = true;
    try { await apiCall('/get-active', 'GET'); } catch (e) {} finally { isPolling = false; }
}

export function localHideSmsCard(id) {
    const strId = String(id);
    const hiddenStatus = globalOrders[strId] ? globalOrders[strId].hidden : false;
    db.ref(`OTP/${activeProviderKey}/${currentServerName}/${strId}/hidden`).set(!hiddenStatus);
}
window.localHideSmsCard = localHideSmsCard;

export function copyPhoneNumber(txt, iconId) {
    navigator.clipboard.writeText(txt);
    const icon = document.getElementById(iconId);
    if(icon) { icon.className = "fa-solid fa-circle-check"; icon.style.color = "var(--fb-green)"; setTimeout(() => { icon.className = "fa-regular fa-copy"; icon.style.color = "var(--fb-muted)"; }, 1500); }
}
window.copyPhoneNumber = copyPhoneNumber;

export function copyOtpCode(otp, element) {
    const cleanUrl = extractUrlFromText(otp);
    const valueToCopy = cleanUrl || otp;

    if (navigator.clipboard && window.isSecureContext) {
        navigator.clipboard.writeText(valueToCopy).catch(() => {});
    } else {
        const textArea = document.createElement("textarea");
        textArea.value = valueToCopy;
        textArea.style.position = "fixed";
        textArea.style.left = "-999999px";
        document.body.appendChild(textArea);
        textArea.focus();
        textArea.select();
        try { document.execCommand('copy'); } catch (err) {}
        document.body.removeChild(textArea);
    }

    if (element.querySelector('.otp-copied-icon')) return;
    const originalHTML = element.innerHTML;
    element.innerHTML = originalHTML + '<i class="fa-solid fa-circle-check otp-copied-icon" style="color: var(--fb-green); font-size: 24px; margin-left: 12px;"></i>';
    setTimeout(() => { element.innerHTML = originalHTML; }, 1500);
}
window.copyOtpCode = copyOtpCode;

function renderSmsOrders() {
    const wrapActive = document.getElementById('wrapper-active-orders');
    const wrapHidden = document.getElementById('inner-hidden-orders');
    if(!wrapActive || !wrapHidden) return;
    
    let activeHTML = ''; let hiddenHTML = '';
    let ordersList = Object.keys(globalOrders).map(id => ({ id: id, ...globalOrders[id] })).sort((a,b) => b.created_at - a.created_at);

    ordersList.forEach(o => {
        let phone = o.phone || o.phone_number;
        
        if (!phone || String(phone).trim() === "" || phone === "undefined" || phone === "null") {
            db.ref(`OTP/${activeProviderKey}/${currentServerName}/${o.id}`).remove();
            return; 
        }

        if (phone.startsWith('62')) phone = '0' + phone.substring(2);
        
        const price = o.price || 0;
        const opName = cleanOpName(o.operator);
        let orderTime = o.created_at || Date.now();
        const expire = orderTime + 1200000; 
        const passed2Mins = (Date.now() - orderTime) >= 120000; 

        let otpKey = `${o.id}_${o.otp_received_at || 'null'}`; 
        if (o.otp_code && o.otp_received_at && !notifiedOtps.includes(otpKey)) {
            playSimpleSound('otp');
            showOtpSuccessNotif(); 
            notifiedOtps.push(otpKey);
            if (notifiedOtps.length > 50) notifiedOtps.shift();
            localStorage.setItem('sms_notified_otps', JSON.stringify(notifiedOtps));
        }

        let currentOtp = (o.otp_code && String(o.otp_code).trim() !== "") ? String(o.otp_code) : null;
        let hist = o.otp_history || []; 
        
        let needsDbUpdate = false;
        let dbUpdates = {};

        if (currentOtp && o.otp_received_at) {
            let lastHist = hist.length > 0 ? hist[hist.length - 1] : null;
            if (!lastHist || lastHist.time !== o.otp_received_at) {
                let newHist = [...hist, { code: currentOtp, time: o.otp_received_at }];
                dbUpdates.otp_history = newHist;
                
                if (o.waiting_for_new_otp) dbUpdates.waiting_for_new_otp = false;
                
                needsDbUpdate = true;
                hist = newHist; 
            }
        }

        if (needsDbUpdate) {
            db.ref(`OTP/${activeProviderKey}/${currentServerName}/${o.id}`).update(dbUpdates);
        }

        let items = hist.map(h => h.code);
        let hasReceivedOtp = Boolean(currentOtp || (Array.isArray(hist) && hist.length > 0));
        
        if (o.waiting_for_new_otp || items.length === 0) {
            items.push("LOADING");
        }

        if (window.orderOtpCount[o.id] !== items.length) {
            window.orderOtpCount[o.id] = items.length;
            window.orderOtpIndex[o.id] = items.length - 1; 
        }
        
        if (window.orderOtpIndex[o.id] === undefined) window.orderOtpIndex[o.id] = items.length - 1;
        let currentIndex = window.orderOtpIndex[o.id];
        if (currentIndex >= items.length) currentIndex = items.length - 1;
        if (currentIndex < 0) currentIndex = 0;
        window.orderOtpIndex[o.id] = currentIndex;

        let canGoLeft = currentIndex > 0;
        let canGoRight = currentIndex < items.length - 1;
        let displayItem = items[currentIndex];

        let otpContentHTML = "";
        if (displayItem === "LOADING") {
            otpContentHTML = `<div class="loader-bars"><span></span><span></span><span></span></div>`;
        } else {
            const detectedUrl = extractUrlFromText(displayItem);
            const safeCopyPayload = escapeJsSingleQuote(detectedUrl || displayItem);
            const labelText = detectedUrl ? "URL" : String(displayItem).replace(/(\d{3})(?=\d)/g, '$1 ');

            otpContentHTML = `<span onclick="copyOtpCode('${safeCopyPayload}', this)" style="cursor:pointer; color:#00897B; letter-spacing:6px; font-size:31px; font-weight:900; display: inline-flex; align-items: center;">${labelText}</span>`;
        }

        let leftArrowColor = canGoLeft ? 'var(--fb-blue)' : '#e0e0e0';
        let rightArrowColor = canGoRight ? 'var(--fb-blue)' : '#e0e0e0';
        
        let otpDisplay = `
            <div style="display:flex; align-items:center; justify-content:space-between; width:100%; padding:0 15px;">
                <i class="fa-solid fa-circle-chevron-left" onclick="${canGoLeft ? `window.navigateOtp('${o.id}', -1)` : ''}" style="font-size:26px; color:${leftArrowColor}; cursor:${canGoLeft ? 'pointer' : 'default'}; transition: 0.2s;"></i>
                <div style="flex:1; text-align:center; min-height:40px; display:flex; align-items:center; justify-content:center;">
                    ${otpContentHTML}
                </div>
                <i class="fa-solid fa-circle-chevron-right" onclick="${canGoRight ? `window.navigateOtp('${o.id}', 1)` : ''}" style="font-size:26px; color:${rightArrowColor}; cursor:${canGoRight ? 'pointer' : 'default'}; transition: 0.2s;"></i>
            </div>
            ${items.length > 1 ? `<div style="font-size:10px; font-weight:900; color:var(--fb-muted); margin-top:10px;">OTP <span style="color:var(--fb-blue);">${currentIndex + 1}</span> DARI <span style="color:var(--fb-blue);">${items.length}</span></div>` : ''}
        `;
            
        let isOnLatestAndValid = (currentIndex === items.length - 1) && (displayItem !== "LOADING");
        let canFinishOrder = activeProviderKey === "smsbower" ? hasReceivedOtp : isOnLatestAndValid;

        const resendState = isOnLatestAndValid ? '' : 'disabled';
        const cancelState = passed2Mins && !isOnLatestAndValid ? '' : 'disabled';
        const replaceState = passed2Mins && !isOnLatestAndValid ? '' : 'disabled';
        
        const displayPrice = formatDisplayPrice(price, PROVIDERS[activeProviderKey].currency);
        const htmlStr = createCardHTML(o.id, phone, displayPrice, resendState, cancelState, replaceState, otpDisplay, canFinishOrder, o.is_recycled, expire, opName, !!o.hidden);

        if (o.hidden) hiddenHTML += htmlStr;
        else activeHTML += htmlStr;
    });

    wrapActive.innerHTML = activeHTML;
    wrapHidden.innerHTML = hiddenHTML;
}

function updateSmsTimers() {
    const now = Date.now();
    document.querySelectorAll('.sms-timer').forEach(el => {
        let end = parseInt(el.dataset.expire); let oId = el.dataset.id;
        if(end && !isNaN(end)) {
            const diff = Math.max(0, Math.floor((end - now)/1000));
            el.innerText = `${Math.floor(diff/60)}:${(diff%60).toString().padStart(2,'0')}`;
            el.style.color = diff < 600 ? "var(--fb-red)" : "var(--fb-blue)"; 

            if ((now - (end - 1200000)) >= 120000) {
                let card = document.getElementById(`order-${activeProviderKey}-${oId}`);
                if (card && card.querySelector('.btn-cancel[disabled]')) {
                    if (card.querySelector('.loader-bars')) {
                        card.querySelector('.btn-cancel').removeAttribute('disabled');
                        card.querySelector('.btn-replace').removeAttribute('disabled');
                    }
                }
            }
        }
    });
}

// =============================================
// TINDAKAN API & OPTIMISTIC UI
// =============================================
export async function actSms(action, id) {
    if (!await showModal("Konfirmasi", "Lanjutkan aksi ini?", "confirm")) return;

    if (action === 'replace') {
        const jCancel = await apiCall('/order-action', 'POST', { id, action: 'cancel' });
        if (jCancel.success) {
            const oldPid = localStorage.getItem(`pid_${activeProviderKey}_${id}`);
            const oldPrice = localStorage.getItem(`price_${activeProviderKey}_${id}`);
            const oldOp = localStorage.getItem(`op_${activeProviderKey}_${id}`) || "any";
            
            if (oldPid && oldPrice) await executeBuySms(oldPid, oldPrice, oldOp, oldOp, "");
            else showModal("Info", "Nomor dibatalkan, silakan pilih ulang.", "alert");
        }
        return; 
    }

    if (action === 'resend') {
        if (globalOrders[id]) {
            globalOrders[id].waiting_for_new_otp = true;
            delete window.orderOtpIndex[id]; 
            delete window.orderOtpCount[id]; 
            renderSmsOrders(); 

            db.ref(`OTP/${activeProviderKey}/${currentServerName}/${id}`).update({
                waiting_for_new_otp: true
            });
        }
        
        if (activeProviderKey === 'herosms' || activeProviderKey === 'smscode') {
            return; 
        }
    }

    const j = await apiCall('/order-action', 'POST', { id, action });
    if (j.success) {
        if (action === 'finish' || action === 'cancel') {
            delete window.orderOtpIndex[id];
            delete window.orderOtpCount[id];
        }
        pollSms(); updateSmsBal();
    } else {
        if (action === 'resend') {
             if (globalOrders[id]) globalOrders[id].waiting_for_new_otp = null;
             renderSmsOrders();
             db.ref(`OTP/${activeProviderKey}/${currentServerName}/${id}`).update({
                waiting_for_new_otp: null
            });
        }
        showModal("Gagal", j.error?.message || "Aksi ditolak server.", "alert");
    }
}
window.actSms = actSms;
