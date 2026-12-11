import { db } from './firebase.js';
import { showModal, closeModal } from './ui.js';

let shopeeDataCache = {}; 
let userAdmin = null;

window.addEventListener('authStateChanged', (e) => { 
    userAdmin = e.detail; 
    renderShopee(); 
});

db.ref('linkshopee').on('value', snap => { 
    shopeeDataCache = snap.val() || {}; 
    renderShopee(); 
});

// Dinonaktifkan karena kolom harga kini digunakan untuk teks biasa / cadangan link
export function formatRupiah(el) {}
window.formatRupiah = formatRupiah;

// Mengubah kolom harga (#shopee-price) menjadi textarea agar mendukung Enter untuk cadangan link
function ensurePriceTextarea() {
    let priceEl = document.getElementById('shopee-price');
    if (!priceEl) return null;

    if (priceEl.tagName.toLowerCase() !== 'textarea') {
        const textarea = document.createElement('textarea');
        textarea.id = 'shopee-price';
        textarea.className = priceEl.className;
        textarea.style.cssText = priceEl.style.cssText;
        textarea.style.height = '80px';
        textarea.style.resize = 'vertical';
        textarea.style.textAlign = 'left';
        textarea.placeholder = 'Cadangan Link (Opsional, pisahkan dengan Enter)';
        textarea.value = priceEl.value || '';
        priceEl.parentNode.replaceChild(textarea, priceEl);
        priceEl = textarea;
    } else {
        priceEl.removeAttribute('onkeyup');
        priceEl.removeAttribute('oninput');
        priceEl.placeholder = 'Cadangan Link (Opsional, pisahkan dengan Enter)';
    }
    return priceEl;
}

// Memastikan kolom nomor urut (#shopee-order) berada tepat di atas kolom harga/cadangan link (#shopee-price)
function ensureOrderInput(priceEl = document.getElementById('shopee-price')) {
    let orderInput = document.getElementById('shopee-order');
    const refEl = priceEl || document.getElementById('shopee-desc');
    if (!refEl || !refEl.parentNode) return orderInput;

    if (!orderInput) {
        orderInput = document.createElement('input');
        orderInput.type = 'number';
        orderInput.id = 'shopee-order';
        orderInput.min = '1';
        orderInput.placeholder = 'Nomor Urutan Tetap (Opsional: 1, 2, 3...)';
        const styleSource = document.getElementById('shopee-desc') || refEl;
        orderInput.className = styleSource.className;
        orderInput.style.cssText = styleSource.style.cssText;
        orderInput.style.height = '';
        refEl.parentNode.insertBefore(orderInput, refEl);
    } else if (priceEl && orderInput.nextElementSibling !== priceEl) {
        priceEl.parentNode.insertBefore(orderInput, priceEl);
    }
    return orderInput;
}

function getOrderNum(item) {
    if (item.orderNum !== null && item.orderNum !== undefined && item.orderNum !== '' && !isNaN(Number(item.orderNum))) {
        return Number(item.orderNum);
    }
    if (item.order !== null && item.order !== undefined && item.order !== '' && !isNaN(Number(item.order))) {
        return Number(item.order);
    }
    return null;
}

function isCardPinned(item) {
    if (typeof item.isPinned === 'boolean') return item.isPinned;
    return !!item.pinnedAt;
}

export function openShopeeModal(key = null) {
    document.getElementById('shopee-edit-key').value = key || "";
    
    const urlInput = document.getElementById('shopee-url');
    const priceInput = ensurePriceTextarea();
    const descInput = document.getElementById('shopee-desc');
    const orderInput = ensureOrderInput(priceInput);
    const modalTitle = document.getElementById('modal-shopee-title');

    if (priceInput) {
        priceInput.style.display = "block";
        priceInput.style.height = "80px";
        priceInput.placeholder = "Cadangan Link (Opsional, pisahkan dengan Enter)";
    }
    if (descInput) descInput.style.display = "block";
    if (orderInput) orderInput.style.display = "block";

    urlInput.style.height = "60px"; 
    urlInput.style.textAlign = "left"; 
    urlInput.placeholder = "URL Link";

    if (key === 'ID_RANDOM_LOCKED') {
        modalTitle.innerText = "Edit Daftar Link Acak";
        if (priceInput) priceInput.style.display = "none";
        if (descInput) descInput.style.display = "none";
        if (orderInput) orderInput.style.display = "none";
        urlInput.style.height = "300px"; 
        urlInput.placeholder = ""; 
    } else {
        modalTitle.innerText = key ? "Edit Link Shopee" : "Tambah Link Shopee";
    }

    if (key && shopeeDataCache[key]) {
        const item = shopeeDataCache[key];
        const orderVal = getOrderNum(item);
        document.getElementById('shopee-title').value = item.title || "";
        document.getElementById('shopee-url').value = item.url || "";
        if (priceInput) priceInput.value = item.price || "";
        if (descInput) descInput.value = item.desc || "";
        if (orderInput) orderInput.value = orderVal !== null ? orderVal : "";
    } else {
        document.getElementById('shopee-title').value = "";
        document.getElementById('shopee-url').value = "";
        if (priceInput) priceInput.value = "";
        if (descInput) descInput.value = "";
        if (orderInput) orderInput.value = "";
    }
    
    document.getElementById('modal-shopee-form').classList.add('active');
    document.documentElement.style.overflow = 'hidden'; 
    document.body.style.overflow = 'hidden';
}
window.openShopeeModal = openShopeeModal;

export function closeShopeeForm() { closeModal('modal-shopee-form'); }
window.closeShopeeForm = closeShopeeForm;

export function saveShopee() {
    const key = document.getElementById('shopee-edit-key').value;
    let rawTitle = document.getElementById('shopee-title').value.trim(); 
    const u = document.getElementById('shopee-url').value.trim();
    const priceInput = document.getElementById('shopee-price');
    const p = priceInput ? priceInput.value.trim() : ""; 
    const d = document.getElementById('shopee-desc').value.trim(); 
    const orderInput = document.getElementById('shopee-order');
    const rawOrder = orderInput ? orderInput.value.trim() : "";
    const orderNum = (rawOrder !== "" && !isNaN(Number(rawOrder))) ? Number(rawOrder) : null;
    
    if (!rawTitle) rawTitle = "---";
    const t = rawTitle.toUpperCase();
    
    const data = { 
        title: t, 
        url: u, 
        price: p, 
        desc: d, 
        orderNum: orderNum,
        order: null,
        updatedAt: Date.now() 
    };
    
    if (key) {
        db.ref('linkshopee/' + key).update(data).then(() => closeModal('modal-shopee-form'));
    } else {
        data.isPinned = false;
        data.createdAt = Date.now();
        db.ref('linkshopee').push(data).then(() => closeModal('modal-shopee-form'));
    }
}
window.saveShopee = saveShopee;

// PINDAH KE PENGINGAT BILA DIHAPUS
export async function deleteShopee(key) { 
    if (await showModal("Hapus Link", "Pindahkan kartu ini ke Pengingat?", "danger")) {
        const itemToTrash = shopeeDataCache[key];
        if (itemToTrash) {
            itemToTrash.deletedAt = Date.now();
            try {
                await db.ref('shopee_trash/' + key).set(itemToTrash);
                await db.ref('linkshopee/' + key).remove();
            } catch(e) {
                console.error(e);
            }
        }
    }
}
window.deleteShopee = deleteShopee;

export function togglePinShopee(key, currentPinStatus) {
    db.ref('linkshopee/' + key).update({ 
        isPinned: !currentPinStatus, 
        pinnedAt: null,
        updatedAt: Date.now() 
    });
}
window.togglePinShopee = togglePinShopee;

function getPriorityGroup(item) {
    const hasNum = getOrderNum(item) !== null;
    const isPinned = isCardPinned(item);

    if (hasNum && isPinned) return 1;   // Kelompok 1: Berisi angka + dicentang (pin)
    if (hasNum && !isPinned) return 2;  // Kelompok 2: Berisi angka saja
    if (!hasNum && isPinned) return 3;  // Kelompok 3: Tanpa angka + dicentang (pin)
    return 4;                           // Kelompok 4: Tanpa angka + tidak dicentang
}

function renderShopee() {
    const container = document.getElementById('shopee-container'); 
    if (!container) return;
    
    container.innerHTML = "";
    const isAdmin = !!userAdmin;

    let randomCardData = shopeeDataCache['ID_RANDOM_LOCKED'];
    if (randomCardData || isAdmin) {
        const wrapRandom = document.createElement('div');
        wrapRandom.style.cssText = 'display:flex; align-items:center; background:#fffbf0; border:1px solid #f1c40f; border-radius:10px; padding:12px; margin-bottom:10px; box-shadow:0 2px 4px rgba(0,0,0,0.02); transition:all 0.2s; flex-shrink:0;';

        if (randomCardData) {
            let adminBtns = isAdmin ? `<div style="display:flex; margin-left:10px;"><button onclick="openShopeeModal('ID_RANDOM_LOCKED')" style="background:#fef5d9; border:none; color:#d4ac0d; cursor:pointer; width:32px; height:32px; border-radius:6px; display:flex; align-items:center; justify-content:center;" title="Edit"><i class="fa-solid fa-pen" style="font-size:12px;"></i></button></div>` : '';
            wrapRandom.innerHTML = `
                <button onclick="actionRandomLink(event, 'ID_RANDOM_LOCKED', 'copy', this)" style="background:#fff; border:1px solid #f1c40f; width:40px; height:40px; border-radius:8px; display:flex; align-items:center; justify-content:center; color:#d4ac0d; cursor:pointer; margin-right:12px; flex-shrink:0;">
                    <i class="fa-regular fa-copy"></i>
                </button>
                <div onclick="actionRandomLink(event, 'ID_RANDOM_LOCKED', 'open')" style="flex:1; cursor:pointer; overflow:hidden;">
                    <div style="font-weight:800; color:#1c1e21; font-size:14px; display:flex; align-items:center;"><i class="fa-solid fa-lock" style="color:#f1c40f; margin-right:6px; font-size:12px;"></i> ${randomCardData.title}</div>
                    <div style="font-size:11px; color:#8a8d91; margin-top:3px;">Sistem Daftar Link Acak</div>
                </div>
                ${adminBtns}
            `;
        } else {
            wrapRandom.innerHTML = `<div style="flex:1; cursor:pointer; text-align:center; padding:5px;" onclick="openShopeeModal('ID_RANDOM_LOCKED')"><span style="color:#d4ac0d; font-weight:800;"><i class="fa-solid fa-plus"></i> Setup Kartu Link Acak</span></div>`;
        }
        container.appendChild(wrapRandom);
    }

    let orderedShopee = Object.keys(shopeeDataCache)
        .filter(k => k !== 'ID_RANDOM_LOCKED')
        .map(k => ({ key: k, ...shopeeDataCache[k] }));
        
    orderedShopee.sort((a, b) => {
        const groupA = getPriorityGroup(a);
        const groupB = getPriorityGroup(b);
        if (groupA !== groupB) return groupA - groupB;

        // Kelompok 1 & 2 (memiliki nomor urutan)
        if (groupA === 1 || groupA === 2) {
            const numA = getOrderNum(a);
            const numB = getOrderNum(b);
            if (numA !== numB) return numA - numB;

            // Jika angka sama, dahulukan yang paling lama dimasukkan
            const hasCreatedA = typeof a.createdAt === 'number';
            const hasCreatedB = typeof b.createdAt === 'number';
            if (hasCreatedA && hasCreatedB && a.createdAt !== b.createdAt) {
                return a.createdAt - b.createdAt;
            }
            if (hasCreatedA !== hasCreatedB) {
                return hasCreatedA ? 1 : -1; // Data lama tanpa createdAt lebih dulu
            }
            return a.key.localeCompare(b.key); // Push key Firebase terlama lebih dulu
        }

        // Kelompok 3 & 4 (tanpa nomor urutan, mengikuti urutan bawaan)
        let timeA = a.updatedAt || 0; 
        let timeB = b.updatedAt || 0;
        if (timeA !== timeB) return timeB - timeA; 
        return b.key.localeCompare(a.key);
    });

    orderedShopee.forEach((data) => {
        const wrapper = document.createElement('div');
        const isPinned = isCardPinned(data);
        const orderVal = getOrderNum(data);
        const hasNum = orderVal !== null;

        // Warna kartu berubah hijau saat dicentang (pin)
        let bgStyle = isPinned ? 'background:#e8f8ec;' : 'background:#fff;';
        let borderStyle = isPinned ? 'border:1px solid #28a745;' : 'border:1px solid #e4e6eb;';
        wrapper.style.cssText = `display:flex; align-items:center; ${bgStyle} ${borderStyle} border-radius:10px; padding:12px; margin-bottom:10px; box-shadow:0 2px 4px rgba(0,0,0,0.02); transition:all 0.2s; flex-shrink:0;`;
        
        // Kolom price (cadangan link) tidak ditampilkan di kartu menu
        let dsc = data.desc ? `<span style="background:#f0f2f5; color:#65676b; padding:3px 6px; border-radius:4px; font-size:10px; font-weight:700;">${data.desc}</span>` : '';
        let tagsHTML = dsc ? `<div style="display:flex; gap:6px; margin-top:5px; flex-wrap:wrap;">${dsc}</div>` : '';

        let orderBadge = hasNum ? `<span style="background:${isPinned ? '#28a745' : '#1877f2'}; color:#fff; padding:1px 6px; border-radius:4px; font-size:11px; font-weight:800; margin-right:6px;">#${orderVal}</span>` : '';
        let checkIconTitle = isPinned ? `<i class="fa-solid fa-check" style="color:#28a745; margin-right:6px; font-size:13px;"></i>` : '';

        let adminBtns = isAdmin ? `
            <div style="display:flex; gap:6px; margin-left:10px;">
                <button onclick="togglePinShopee('${data.key}', ${isPinned})" title="${isPinned ? 'Lepas Centang/Pin' : 'Centang & Pin'}" style="background:${isPinned ? '#28a745' : '#f0f2f5'}; border:none; color:${isPinned ? '#fff' : '#65676b'}; cursor:pointer; width:32px; height:32px; border-radius:6px; display:flex; align-items:center; justify-content:center;">
                    <i class="fa-solid fa-check" style="font-size:13px;"></i>
                </button>
                <button onclick="openShopeeModal('${data.key}')" style="background:#f0f2f5; border:none; color:#65676b; cursor:pointer; width:32px; height:32px; border-radius:6px; display:flex; align-items:center; justify-content:center;"><i class="fa-solid fa-pen" style="font-size:12px;"></i></button>
                <button onclick="deleteShopee('${data.key}')" style="background:#fce8e6; border:none; color:#e41e3f; cursor:pointer; width:32px; height:32px; border-radius:6px; display:flex; align-items:center; justify-content:center;"><i class="fa-solid fa-trash" style="font-size:12px;"></i></button>
            </div>` : '';

        wrapper.innerHTML = `
            <button onclick="copyShopeeLink(event, '${data.url}', this)" style="background:${isPinned ? '#d4f1dc' : '#f0f2f5'}; border:none; width:40px; height:40px; border-radius:8px; display:flex; align-items:center; justify-content:center; color:${isPinned ? '#1e7e34' : '#65676b'}; cursor:pointer; margin-right:12px; flex-shrink:0;">
                <i class="fa-regular fa-copy"></i>
            </button>
            <div onclick="openShopeeUrl(event, '${data.url}')" style="flex:1; cursor:pointer; overflow:hidden;">
                <div style="font-weight:800; color:#1c1e21; font-size:14px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; display:flex; align-items:center;">
                    ${orderBadge}${checkIconTitle}<span style="overflow:hidden; text-overflow:ellipsis;">${data.title}</span>
                </div>
                ${tagsHTML}
            </div>
            ${adminBtns}
        `;
        container.appendChild(wrapper);
    });
}

export async function openShopeeUrl(event, url) {
    event.preventDefault(); event.stopPropagation();
    if (!url || (!url.startsWith('http://') && !url.startsWith('https://'))) { showModal("Peringatan", "Data ini tidak memiliki link yang valid.", "alert"); return; }
    if (await showModal("Buka Link", "Apakah kamu ingin menuju link ini?", "info")) window.open(url, '_blank');
}
window.openShopeeUrl = openShopeeUrl;

export function copyShopeeLink(event, url, btnElement) {
    event.preventDefault(); event.stopPropagation();
    if (!url) return showModal("Peringatan", "Data kosong.", "alert");
    navigator.clipboard.writeText(url).then(() => {
        const originalIcon = btnElement.innerHTML; 
        btnElement.innerHTML = '<i class="fa-solid fa-check" style="color:var(--fb-green);"></i>'; 
        setTimeout(() => { btnElement.innerHTML = originalIcon; }, 1500);
    });
}
window.copyShopeeLink = copyShopeeLink;

export async function actionRandomLink(event, key, action = 'open', btnElement = null) {
    event.preventDefault(); event.stopPropagation();
    let cardData = shopeeDataCache[key];
    if (!cardData || !cardData.url) return;
    let links = cardData.url.split('\n').map(l => l.trim()).filter(l => l.startsWith('http'));
    if (links.length === 0) return showModal("Peringatan", "Belum ada link valid.", "alert");
    let randomLink = links[Math.floor(Math.random() * links.length)];

    if (action === 'copy' && btnElement) {
        navigator.clipboard.writeText(randomLink).then(() => {
            const originalIcon = btnElement.innerHTML; 
            btnElement.innerHTML = '<i class="fa-solid fa-check" style="color:var(--fb-green);"></i>'; 
            setTimeout(() => { btnElement.innerHTML = originalIcon; }, 1500);
        });
    } else {
        if (await showModal("Buka Link", "Apakah kamu ingin menuju link acak ini?", "info")) window.open(randomLink, '_blank');
    }
}
window.actionRandomLink = actionRandomLink;

document.addEventListener('DOMContentLoaded', () => {
    const priceEl = ensurePriceTextarea();
    ensureOrderInput(priceEl);

    const shopeeTitleInput = document.getElementById('shopee-title');
    if (shopeeTitleInput) shopeeTitleInput.addEventListener('input', function() { this.value = this.value.toUpperCase(); });
    const formModal = document.getElementById('modal-shopee-form');
    if (formModal) formModal.addEventListener('click', function(e) { if (e.target === formModal) closeShopeeForm(); });
});
