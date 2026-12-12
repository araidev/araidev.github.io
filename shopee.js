import { db } from './firebase.js';
import { showModal, closeModal } from './ui.js';

let shopeeDataCache = {}; 
let userAdmin = null;
let openSubmenuKey = null;

const COLOR_STATUS_CONFIG = {
    red: {
        label: 'MERAH',
        priority: 1,
        bg: '#fdeaea',
        border: '#e41e3f',
        accent: '#e41e3f',
        text: '#b71c1c',
        copyBg: '#fad2d6',
        copyColor: '#b71c1c'
    },
    blue: {
        label: 'BIRU',
        priority: 2,
        bg: '#e7f3ff',
        border: '#1877f2',
        accent: '#1877f2',
        text: '#0d47a1',
        copyBg: '#cfe4fc',
        copyColor: '#0d47a1'
    },
    purple: {
        label: 'UNGU',
        priority: 3,
        bg: '#f3e8ff',
        border: '#8e24aa',
        accent: '#8e24aa',
        text: '#6a1b9a',
        copyBg: '#e5d0ff',
        copyColor: '#6a1b9a'
    }
};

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

function escapeHTML(str) {
    if (str === null || str === undefined) return '';
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function escapeJSAttr(str) {
    if (str === null || str === undefined) return '';
    return String(str)
        .replace(/\\/g, '\\\\')
        .replace(/'/g, "\\'")
        .replace(/"/g, '&quot;')
        .replace(/\r/g, '')
        .replace(/\n/g, '\\n');
}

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
        textarea.placeholder = '';
        textarea.value = priceEl.value || '';
        priceEl.parentNode.replaceChild(textarea, priceEl);
        priceEl = textarea;
    } else {
        priceEl.removeAttribute('onkeyup');
        priceEl.removeAttribute('oninput');
        priceEl.placeholder = '';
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
        orderInput.placeholder = 'Nomor';
        const styleSource = document.getElementById('shopee-desc') || refEl;
        orderInput.className = styleSource.className;
        orderInput.style.cssText = styleSource.style.cssText;
        orderInput.style.height = '';
        refEl.parentNode.insertBefore(orderInput, refEl);
    } else {
        orderInput.placeholder = 'Nomor';
        if (priceEl && orderInput.nextElementSibling !== priceEl) {
            priceEl.parentNode.insertBefore(orderInput, priceEl);
        }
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

function getColorStatus(item) {
    if (!item || !item.colorStatus) return null;
    return COLOR_STATUS_CONFIG[item.colorStatus] ? item.colorStatus : null;
}

function getColorLabel(item) {
    if (!item || !item.colorLabel) return null;
    return COLOR_STATUS_CONFIG[item.colorLabel] ? item.colorLabel : null;
}

function isCardPinned(item) {
    if (getColorStatus(item)) return false;
    if (typeof item.isPinned === 'boolean') return item.isPinned;
    return !!item.pinnedAt;
}

function getActiveColorOwners() {
    const owners = { red: null, blue: null, purple: null };
    Object.keys(shopeeDataCache).forEach(k => {
        if (k === 'ID_RANDOM_LOCKED') return;
        const c = getColorStatus(shopeeDataCache[k]);
        if (c && !owners[c]) owners[c] = k;
    });
    return owners;
}

function closeShopeeSubmenu() {
    const existing = document.getElementById('shopee-action-submenu');
    if (existing) existing.remove();
    openSubmenuKey = null;
}

export function openShopeeModal(key = null) {
    closeShopeeSubmenu();
    document.getElementById('shopee-edit-key').value = key || "";
    
    const titleInput = document.getElementById('shopee-title');
    const urlInput = document.getElementById('shopee-url');
    const priceInput = ensurePriceTextarea();
    const descInput = document.getElementById('shopee-desc');
    const orderInput = ensureOrderInput(priceInput);
    const modalTitle = document.getElementById('modal-shopee-title');

    if (titleInput) titleInput.placeholder = "Nama";
    if (priceInput) {
        priceInput.style.display = "block";
        priceInput.style.height = "80px";
        priceInput.placeholder = "";
    }
    if (descInput) descInput.style.display = "block";
    if (orderInput) {
        orderInput.style.display = "block";
        orderInput.placeholder = "Nomor";
    }

    urlInput.style.height = "60px"; 
    urlInput.style.textAlign = "left"; 
    urlInput.placeholder = "Link";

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
        if (titleInput) titleInput.value = item.title || "";
        urlInput.value = item.url || "";
        if (priceInput) priceInput.value = item.price || "";
        if (descInput) descInput.value = item.desc || "";
        if (orderInput) orderInput.value = orderVal !== null ? orderVal : "";
    } else {
        if (titleInput) titleInput.value = "";
        urlInput.value = "";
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
        data.colorStatus = null;
        data.colorLabel = null;
        data.createdAt = Date.now();
        db.ref('linkshopee').push(data).then(() => closeModal('modal-shopee-form'));
    }
}
window.saveShopee = saveShopee;

// PINDAH KE RIWAYAT BILA DIHAPUS
export async function deleteShopee(key) { 
    closeShopeeSubmenu();
    if (await showModal("Hapus Link", "Pindahkan kartu ini ke Pengingat?", "danger")) {
        const sourceItem = shopeeDataCache[key];
        if (sourceItem) {
            const currentColor = getColorStatus(sourceItem);
            const wasChecked = isCardPinned(sourceItem);
            const checkedColorLabel = wasChecked ? getColorLabel(sourceItem) : null;

            let historyStatus = 'white';
            let originColor = null;

            if (wasChecked) {
                // Dihapus saat ceklist -> Hijau (bawa label warna jika sebelumnya dari MERAH/BIRU/UNGU)
                historyStatus = 'green';
                originColor = checkedColorLabel;
            } else if (currentColor) {
                // Dihapus saat kondisi MERAH/BIRU/UNGU -> Abu-abu + label warna asal
                historyStatus = 'gray';
                originColor = currentColor;
            } else {
                // Dihapus saat kondisi Normal -> Putih tanpa label
                historyStatus = 'white';
                originColor = null;
            }

            const itemToTrash = {
                ...sourceItem,
                deletedAt: Date.now(),
                historyStatus: historyStatus,
                originColor: originColor,
                wasChecked: historyStatus === 'green',
                isGrayHistory: historyStatus === 'gray',
                isBlocked: false
            };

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

// BLOKIR KARTU (HANYA AKTIF SAAT MERAH / BIRU / UNGU) -> RIWAYAT ABU-ABU + LABEL ASAL
export async function blockShopeeCard(key) {
    closeShopeeSubmenu();
    const sourceItem = shopeeDataCache[key];
    if (!sourceItem) return;

    const currentColor = getColorStatus(sourceItem);
    if (!currentColor) {
        await showModal("Tidak Dapat Diblokir", "Menu Blokir hanya aktif saat kartu dalam kondisi MERAH, BIRU, atau UNGU.", "alert");
        return;
    }

    if (await showModal("Blokir Kartu", "Yakin ingin memblokir kartu ini dan memindahkannya ke Riwayat?", "danger")) {
        const itemToTrash = {
            ...sourceItem,
            deletedAt: Date.now(),
            historyStatus: 'gray',
            originColor: currentColor,
            wasChecked: false,
            isGrayHistory: true,
            isBlocked: true
        };
        try {
            await db.ref('shopee_trash/' + key).set(itemToTrash);
            await db.ref('linkshopee/' + key).remove();
        } catch(e) {
            console.error(e);
        }
    }
}
window.blockShopeeCard = blockShopeeCard;

export async function setShopeeStatus(key, status) {
    closeShopeeSubmenu();
    const item = shopeeDataCache[key];
    if (!item) return;

    const currentColor = getColorStatus(item);
    const existingLabel = getColorLabel(item);
    const activeOwners = getActiveColorOwners();

    if (status === 'checked') {
        // Jika pindah dari MERAH/BIRU/UNGU ke Ceklist, simpan label warnanya & bebaskan slot warna
        const nextLabel = currentColor || existingLabel || null;
        db.ref('linkshopee/' + key).update({
            isPinned: true,
            pinnedAt: null,
            colorStatus: null,
            colorLabel: nextLabel,
            updatedAt: Date.now()
        });
        return;
    }

    if (status === 'normal') {
        // Diubah ke Normal dari kondisi apa pun -> reset bersih
        db.ref('linkshopee/' + key).update({
            isPinned: false,
            pinnedAt: null,
            colorStatus: null,
            colorLabel: null,
            updatedAt: Date.now()
        });
        return;
    }

    if (COLOR_STATUS_CONFIG[status]) {
        // Kartu yang sedang aktif warna tertentu tidak bisa langsung pindah ke warna lain
        if (currentColor) {
            if (currentColor !== status) {
                await showModal("Status Terkunci", `Kartu ini sedang dalam kondisi ${COLOR_STATUS_CONFIG[currentColor].label}. Ubah ke Normal atau Ceklist terlebih dahulu.`, "alert");
            }
            return;
        }

        // Warna yang sedang dipakai kartu lain tidak dapat dipilih
        if (activeOwners[status] && activeOwners[status] !== key) {
            await showModal("Warna Sedang Aktif", `Sudah ada kartu lain dengan status ${COLOR_STATUS_CONFIG[status].label}. Nonaktifkan kartu tersebut terlebih dahulu.`, "alert");
            return;
        }

        db.ref('linkshopee/' + key).update({
            isPinned: false,
            pinnedAt: null,
            colorStatus: status,
            colorLabel: null,
            updatedAt: Date.now()
        });
    }
}
window.setShopeeStatus = setShopeeStatus;

// Dipertahankan untuk kompatibilitas bila dipanggil dari modul lain
export function togglePinShopee(key, currentPinStatus) {
    setShopeeStatus(key, currentPinStatus ? 'normal' : 'checked');
}
window.togglePinShopee = togglePinShopee;

export function toggleShopeeSubmenu(event, key, btnElement) {
    event.preventDefault();
    event.stopPropagation();

    if (openSubmenuKey === key) {
        closeShopeeSubmenu();
        return;
    }

    closeShopeeSubmenu();

    const item = shopeeDataCache[key];
    if (!item) return;

    const currentColor = getColorStatus(item);
    const isChecked = isCardPinned(item);
    const isNormal = !currentColor && !isChecked;
    const activeOwners = getActiveColorOwners();

    const menu = document.createElement('div');
    menu.id = 'shopee-action-submenu';
    menu.style.cssText = 'position:fixed; z-index:9999; min-width:175px; background:#fff; border:1px solid #dcdfe6; border-radius:10px; box-shadow:0 8px 24px rgba(0,0,0,0.16); padding:6px; display:flex; flex-direction:column; gap:2px;';

    const canSelectColor = (colorKey) => {
        if (currentColor) return false;
        if (activeOwners[colorKey] && activeOwners[colorKey] !== key) return false;
        return true;
    };

    const options = [
        {
            id: 'checked',
            label: 'Ceklist',
            icon: '<i class="fa-solid fa-check" style="color:#28a745; width:16px; text-align:center;"></i>',
            active: isChecked,
            disabled: false,
            textColor: '#1c1e21',
            onClick: () => setShopeeStatus(key, 'checked')
        },
        {
            id: 'red',
            label: 'Merah',
            icon: '<span style="width:12px; height:12px; border-radius:50%; background:#e41e3f; display:inline-block; margin:0 2px;"></span>',
            active: currentColor === 'red',
            disabled: !canSelectColor('red'),
            textColor: '#b71c1c',
            onClick: () => setShopeeStatus(key, 'red')
        },
        {
            id: 'blue',
            label: 'Biru',
            icon: '<span style="width:12px; height:12px; border-radius:50%; background:#1877f2; display:inline-block; margin:0 2px;"></span>',
            active: currentColor === 'blue',
            disabled: !canSelectColor('blue'),
            textColor: '#0d47a1',
            onClick: () => setShopeeStatus(key, 'blue')
        },
        {
            id: 'purple',
            label: 'Ungu',
            icon: '<span style="width:12px; height:12px; border-radius:50%; background:#8e24aa; display:inline-block; margin:0 2px;"></span>',
            active: currentColor === 'purple',
            disabled: !canSelectColor('purple'),
            textColor: '#6a1b9a',
            onClick: () => setShopeeStatus(key, 'purple')
        },
        {
            id: 'block',
            label: 'Blokir',
            icon: '<i class="fa-solid fa-ban" style="color:#5f6368; width:16px; text-align:center;"></i>',
            active: false,
            disabled: !currentColor,
            textColor: '#3c4043',
            dividerTop: true,
            onClick: () => blockShopeeCard(key)
        },
        {
            id: 'normal',
            label: 'Normal',
            icon: '<i class="fa-solid fa-rotate-left" style="color:#65676b; width:16px; text-align:center;"></i>',
            active: isNormal,
            disabled: false,
            textColor: '#1c1e21',
            onClick: () => setShopeeStatus(key, 'normal')
        }
    ];

    options.forEach(opt => {
        if (opt.dividerTop) {
            const divider = document.createElement('div');
            divider.style.cssText = 'height:1px; background:#ebedf0; margin:3px 4px;';
            menu.appendChild(divider);
        }

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.disabled = opt.disabled;

        const bgActive = opt.active ? '#f0f2f5' : 'transparent';
        const opacity = opt.disabled && !opt.active ? '0.4' : '1';
        const cursor = opt.disabled ? 'not-allowed' : 'pointer';

        btn.style.cssText = `display:flex; align-items:center; justify-content:space-between; gap:8px; width:100%; padding:8px 10px; border:none; border-radius:7px; background:${bgActive}; color:${opt.textColor}; font-size:13px; font-weight:700; text-align:left; cursor:${cursor}; opacity:${opacity};`;

        const rightIndicator = opt.active
            ? '<i class="fa-solid fa-circle-check" style="font-size:11px; color:#28a745;"></i>'
            : (opt.disabled ? '<i class="fa-solid fa-lock" style="font-size:10px; color:#8a8d91;"></i>' : '');

        btn.innerHTML = `
            <span style="display:flex; align-items:center; gap:8px;">
                ${opt.icon}
                <span>${opt.label}</span>
            </span>
            ${rightIndicator}
        `;

        if (!opt.disabled) {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                opt.onClick();
            });
        }

        menu.appendChild(btn);
    });

    menu.addEventListener('click', (e) => e.stopPropagation());
    document.body.appendChild(menu);
    openSubmenuKey = key;

    // Posisikan submenu agar tidak terpotong layar
    const rect = btnElement.getBoundingClientRect();
    const menuRect = menu.getBoundingClientRect();
    let left = rect.right - menuRect.width;
    if (left < 10) left = 10;
    if (left + menuRect.width > window.innerWidth - 10) {
        left = window.innerWidth - menuRect.width - 10;
    }

    let top = rect.bottom + 6;
    if (top + menuRect.height > window.innerHeight - 10) {
        top = rect.top - menuRect.height - 6;
    }
    if (top < 10) top = 10;

    menu.style.left = `${left}px`;
    menu.style.top = `${top}px`;
}
window.toggleShopeeSubmenu = toggleShopeeSubmenu;

function getPriorityGroup(item) {
    const color = getColorStatus(item);
    if (color) return 0; // Paling atas (tepat di bawah Kartu Link Acak)

    const hasNum = getOrderNum(item) !== null;
    const isPinned = isCardPinned(item);

    if (hasNum && isPinned) return 1;   // Kelompok 1: Berisi angka + ceklist
    if (hasNum && !isPinned) return 2;  // Kelompok 2: Berisi angka saja
    if (!hasNum && isPinned) return 3;  // Kelompok 3: Tanpa angka + ceklist
    return 4;                           // Kelompok 4: Tanpa angka + tidak ceklist
}

function renderShopee() {
    closeShopeeSubmenu();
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
                    <div style="font-weight:800; color:#1c1e21; font-size:14px; display:flex; align-items:center;"><i class="fa-solid fa-lock" style="color:#f1c40f; margin-right:6px; font-size:12px;"></i> ${escapeHTML(randomCardData.title)}</div>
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

        // Kelompok 0: Status warna selalu urut MERAH -> BIRU -> UNGU
        if (groupA === 0) {
            const pA = COLOR_STATUS_CONFIG[getColorStatus(a)].priority;
            const pB = COLOR_STATUS_CONFIG[getColorStatus(b)].priority;
            if (pA !== pB) return pA - pB;
        }

        // Kelompok 1 & 2 (memiliki nomor urutan)
        if (groupA === 1 || groupA === 2) {
            const numA = getOrderNum(a);
            const numB = getOrderNum(b);
            if (numA !== numB) return numA - numB;

            const hasCreatedA = typeof a.createdAt === 'number';
            const hasCreatedB = typeof b.createdAt === 'number';
            if (hasCreatedA && hasCreatedB && a.createdAt !== b.createdAt) {
                return a.createdAt - b.createdAt;
            }
            if (hasCreatedA !== hasCreatedB) {
                return hasCreatedA ? 1 : -1;
            }
            return a.key.localeCompare(b.key);
        }

        // Kelompok 3 & 4 (tanpa nomor urutan, mengikuti urutan bawaan)
        let timeA = a.updatedAt || 0; 
        let timeB = b.updatedAt || 0;
        if (timeA !== timeB) return timeB - timeA; 
        return b.key.localeCompare(a.key);
    });

    orderedShopee.forEach((data) => {
        const wrapper = document.createElement('div');
        const colorKey = getColorStatus(data);
        const colorCfg = colorKey ? COLOR_STATUS_CONFIG[colorKey] : null;
        const isPinned = isCardPinned(data);
        const checkedLabelKey = isPinned ? getColorLabel(data) : null;
        const checkedLabelCfg = checkedLabelKey ? COLOR_STATUS_CONFIG[checkedLabelKey] : null;
        const orderVal = getOrderNum(data);
        const hasNum = orderVal !== null;

        let bgStyle = 'background:#fff;';
        let borderStyle = 'border:1px solid #e4e6eb;';
        let copyBtnBg = '#f0f2f5';
        let copyBtnColor = '#65676b';
        let menuBtnBg = '#f0f2f5';
        let menuBtnColor = '#65676b';

        if (colorCfg) {
            bgStyle = `background:${colorCfg.bg};`;
            borderStyle = `border:1px solid ${colorCfg.border};`;
            copyBtnBg = colorCfg.copyBg;
            copyBtnColor = colorCfg.copyColor;
            menuBtnBg = colorCfg.accent;
            menuBtnColor = '#fff';
        } else if (isPinned) {
            bgStyle = 'background:#e8f8ec;';
            borderStyle = 'border:1px solid #28a745;';
            copyBtnBg = '#d4f1dc';
            copyBtnColor = '#1e7e34';
            menuBtnBg = '#28a745';
            menuBtnColor = '#fff';
        }

        wrapper.style.cssText = `display:flex; align-items:center; ${bgStyle} ${borderStyle} border-radius:10px; padding:12px; margin-bottom:10px; box-shadow:0 2px 4px rgba(0,0,0,0.02); transition:all 0.2s; flex-shrink:0;`;
        
        const safeUrlAttr = escapeJSAttr(data.url || '');
        const safeTitle = escapeHTML(data.title || '');
        const safeDesc = escapeHTML(data.desc || '');

        let contentHTML = '';
        if (colorCfg) {
            // Saat MERAH / BIRU / UNGU: teks status di atas, judul asli kartu di bawahnya
            contentHTML = `
                <div style="font-weight:800; color:${colorCfg.text}; font-size:14px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; display:flex; align-items:center;">
                    <span>${colorCfg.label}</span>
                </div>
                <div style="display:flex; gap:6px; margin-top:5px; flex-wrap:wrap; max-width:100%;">
                    <span style="background:rgba(255,255,255,0.75); color:#1c1e21; padding:3px 7px; border-radius:4px; font-size:11px; font-weight:700; max-width:100%; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${safeTitle}</span>
                </div>
            `;
        } else {
            let colorOriginBadge = checkedLabelCfg
                ? `<span style="background:${checkedLabelCfg.accent}; color:#fff; padding:3px 6px; border-radius:4px; font-size:10px; font-weight:800; letter-spacing:0.3px;">${checkedLabelCfg.label}</span>`
                : '';
            let dsc = safeDesc ? `<span style="background:#f0f2f5; color:#65676b; padding:3px 6px; border-radius:4px; font-size:10px; font-weight:700;">${safeDesc}</span>` : '';
            let tagsHTML = (colorOriginBadge || dsc)
                ? `<div style="display:flex; gap:6px; margin-top:5px; flex-wrap:wrap; align-items:center;">${colorOriginBadge}${dsc}</div>`
                : '';
            let orderBadge = hasNum ? `<span style="background:${isPinned ? '#28a745' : '#1877f2'}; color:#fff; padding:1px 6px; border-radius:4px; font-size:11px; font-weight:800; margin-right:6px;">#${orderVal}</span>` : '';
            let checkIconTitle = isPinned ? `<i class="fa-solid fa-check" style="color:#28a745; margin-right:6px; font-size:13px;"></i>` : '';

            contentHTML = `
                <div style="font-weight:800; color:#1c1e21; font-size:14px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; display:flex; align-items:center;">
                    ${orderBadge}${checkIconTitle}<span style="overflow:hidden; text-overflow:ellipsis;">${safeTitle}</span>
                </div>
                ${tagsHTML}
            `;
        }

        let adminBtns = isAdmin ? `
            <div style="display:flex; gap:6px; margin-left:10px;">
                <button onclick="toggleShopeeSubmenu(event, '${data.key}', this)" title="Menu Status" style="background:${menuBtnBg}; border:none; color:${menuBtnColor}; cursor:pointer; width:32px; height:32px; border-radius:6px; display:flex; align-items:center; justify-content:center;">
                    <i class="fa-solid fa-bars" style="font-size:13px;"></i>
                </button>
                <button onclick="openShopeeModal('${data.key}')" style="background:#f0f2f5; border:none; color:#65676b; cursor:pointer; width:32px; height:32px; border-radius:6px; display:flex; align-items:center; justify-content:center;"><i class="fa-solid fa-pen" style="font-size:12px;"></i></button>
                <button onclick="deleteShopee('${data.key}')" style="background:#fce8e6; border:none; color:#e41e3f; cursor:pointer; width:32px; height:32px; border-radius:6px; display:flex; align-items:center; justify-content:center;"><i class="fa-solid fa-trash" style="font-size:12px;"></i></button>
            </div>` : '';

        wrapper.innerHTML = `
            <button onclick="copyShopeeLink(event, '${safeUrlAttr}', this)" style="background:${copyBtnBg}; border:none; width:40px; height:40px; border-radius:8px; display:flex; align-items:center; justify-content:center; color:${copyBtnColor}; cursor:pointer; margin-right:12px; flex-shrink:0;">
                <i class="fa-regular fa-copy"></i>
            </button>
            <div onclick="openShopeeUrl(event, '${safeUrlAttr}')" style="flex:1; cursor:pointer; overflow:hidden;">
                ${contentHTML}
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

document.addEventListener('click', () => closeShopeeSubmenu());
window.addEventListener('scroll', () => closeShopeeSubmenu(), true);
window.addEventListener('resize', () => closeShopeeSubmenu());

document.addEventListener('DOMContentLoaded', () => {
    const priceEl = ensurePriceTextarea();
    ensureOrderInput(priceEl);

    const shopeeTitleInput = document.getElementById('shopee-title');
    if (shopeeTitleInput) {
        shopeeTitleInput.placeholder = 'Nama';
        shopeeTitleInput.addEventListener('input', function() { this.value = this.value.toUpperCase(); });
    }
    const shopeeUrlInput = document.getElementById('shopee-url');
    if (shopeeUrlInput) shopeeUrlInput.placeholder = 'Link';

    const formModal = document.getElementById('modal-shopee-form');
    if (formModal) formModal.addEventListener('click', function(e) { if (e.target === formModal) closeShopeeForm(); });
});
