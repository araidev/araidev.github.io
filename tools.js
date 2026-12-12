import { db } from './firebase.js';
import { showModal } from './ui.js';

let trashCache = {};
let currentCountRef = null;
let currentCountCallback = null;
let editingTrashKey = null;

const ORIGIN_COLOR_MAP = {
    red: { label: 'MERAH', bg: '#e41e3f', color: '#fff' },
    blue: { label: 'BIRU', bg: '#1877f2', color: '#fff' },
    purple: { label: 'UNGU', bg: '#8e24aa', color: '#fff' }
};

function getActiveLayer() {
    return localStorage.getItem('notes_active_layer') || 'Catatan_A';
}

function isLayerLockedState() {
    return localStorage.getItem('notes_layer_locked') === 'true';
}

function isCountDisabledLayer(layer) {
    return layer === 'Catatan_Y' || layer === 'Catatan_Z';
}

function escapeHTML(str) {
    if (str === null || str === undefined) return '';
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

// Menentukan status warna riwayat: 'green' (ceklist), 'gray' (blokir/warna), atau 'white' (normal)
function getTrashHistoryStatus(data) {
    if (!data) return 'white';
    if (data.historyStatus === 'green' || data.historyStatus === 'gray' || data.historyStatus === 'white') {
        return data.historyStatus;
    }
    if (data.isBlocked === true || data.isGrayHistory === true || !!data.colorStatus) {
        return 'gray';
    }
    if (data.wasChecked === true || data.isPinned === true || !!data.pinnedAt) {
        return 'green';
    }
    return 'white';
}

// Menentukan label asal warna: 'red' | 'blue' | 'purple' | null
function getTrashOriginColor(data) {
    if (!data) return null;
    if (Object.prototype.hasOwnProperty.call(data, 'originColor')) {
        return ORIGIN_COLOR_MAP[data.originColor] ? data.originColor : null;
    }
    if (data.colorStatus && ORIGIN_COLOR_MAP[data.colorStatus]) {
        return data.colorStatus;
    }
    if (data.colorLabel && ORIGIN_COLOR_MAP[data.colorLabel]) {
        return data.colorLabel;
    }
    return null;
}

function copyTextFallback(text) {
    if (!text) return;
    if (navigator.clipboard && window.isSecureContext) {
        navigator.clipboard.writeText(text).catch(() => {});
    } else {
        const textArea = document.createElement('textarea');
        textArea.value = text;
        textArea.style.position = 'fixed';
        textArea.style.left = '-999999px';
        document.body.appendChild(textArea);
        textArea.focus();
        textArea.select();
        try {
            document.execCommand('copy');
        } catch (err) {}
        document.body.removeChild(textArea);
    }
}

function setCountButtonsDisabled(disabled) {
    const btnDown = document.getElementById('btn-trash-count-down');
    const btnUp = document.getElementById('btn-trash-count-up');
    const btnReset = document.getElementById('btn-trash-count-reset');

    [btnDown, btnUp, btnReset].forEach(btn => {
        if (!btn) return;
        btn.disabled = disabled;
        btn.style.opacity = disabled ? '0.4' : '1';
        btn.style.cursor = disabled ? 'not-allowed' : 'pointer';
    });
}

window.syncTrashCount = function(layer) {
    const activeLayer = layer || getActiveLayer();
    const trashSelector = document.getElementById('trash-layer-selector');
    const isRedLayer = (activeLayer === 'Catatan_Y' || activeLayer === 'Catatan_Z');

    if (trashSelector) {
        trashSelector.value = activeLayer;
        const locked = isLayerLockedState();
        trashSelector.disabled = locked;
        trashSelector.style.background = locked ? '#f0f2f5' : 'white';
        trashSelector.style.cursor = locked ? 'not-allowed' : 'pointer';
        trashSelector.style.color = isRedLayer ? '#e41e3f' : '#1c1e21';
    }

    if (currentCountRef && currentCountCallback) {
        currentCountRef.off('value', currentCountCallback);
        currentCountRef = null;
        currentCountCallback = null;
    }

    const countEl = document.getElementById('trash-count-value');

    if (isCountDisabledLayer(activeLayer)) {
        setCountButtonsDisabled(true);
        if (countEl) {
            countEl.textContent = '-';
            countEl.style.color = '#a0a3a7';
        }
        return;
    }

    setCountButtonsDisabled(false);
    if (countEl) {
        countEl.style.color = '#1c1e21';
    }

    currentCountRef = db.ref(`trash_count/${activeLayer}`);
    currentCountCallback = snap => {
        const val = snap.val();
        const count = (typeof val === 'number' && val >= 0) ? val : 0;
        if (countEl && !isCountDisabledLayer(getActiveLayer())) {
            countEl.textContent = count;
        }
    };
    currentCountRef.on('value', currentCountCallback);
};

window.onTrashLayerChange = function(val) {
    if (isLayerLockedState()) {
        const trashSelector = document.getElementById('trash-layer-selector');
        if (trashSelector) trashSelector.value = getActiveLayer();
        return;
    }

    if (typeof window.changeLayer === 'function') {
        window.changeLayer(val);
    } else {
        localStorage.setItem('notes_active_layer', val);
        window.syncTrashCount(val);
    }
};

export function initTools() {
    db.ref('shopee_trash').on('value', snap => {
        trashCache = snap.val() || {};
        renderTrash();
    });

    window.syncTrashCount(getActiveLayer());
}

window.updateTrashCount = function(delta) {
    const activeLayer = getActiveLayer();
    if (isCountDisabledLayer(activeLayer)) return;

    db.ref(`trash_count/${activeLayer}`).transaction(curr => {
        const current = (typeof curr === 'number' && curr >= 0) ? curr : 0;
        return Math.max(0, current + delta);
    });
};

window.resetTrashCount = function() {
    const activeLayer = getActiveLayer();
    if (isCountDisabledLayer(activeLayer)) return;

    db.ref(`trash_count/${activeLayer}`).set(0);
};

// Membuat modal Edit & Restore Riwayat secara dinamis (tanpa perlu ubah HTML)
function ensureTrashEditModal() {
    let modal = document.getElementById('modal-trash-edit');
    if (modal) return modal;

    modal = document.createElement('div');
    modal.id = 'modal-trash-edit';
    modal.style.cssText = 'position:fixed; inset:0; background:rgba(0,0,0,0.45); backdrop-filter:blur(2px); display:none; align-items:center; justify-content:center; z-index:9990; padding:18px;';

    modal.innerHTML = `
        <div id="trash-edit-box" style="width:100%; max-width:360px; background:#fff; border-radius:14px; padding:18px; box-shadow:0 12px 30px rgba(0,0,0,0.2);">
            <div style="display:flex; align-items:center; justify-content:space-between; margin-bottom:14px;">
                <div style="font-size:15px; font-weight:800; color:#1c1e21;">Edit Riwayat Kartu</div>
                <button type="button" onclick="closeTrashEditModal()" style="background:#f0f2f5; border:none; color:#65676b; width:30px; height:30px; border-radius:8px; cursor:pointer; display:flex; align-items:center; justify-content:center;">
                    <i class="fa-solid fa-xmark"></i>
                </button>
            </div>

            <div id="trash-edit-card-title" style="font-size:12px; font-weight:700; color:#65676b; background:#f8f9fa; border:1px solid #e4e6eb; border-radius:8px; padding:8px 10px; margin-bottom:14px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;"></div>

            <div style="margin-bottom:12px;">
                <label for="trash-edit-status" style="display:block; font-size:11px; font-weight:700; color:#65676b; margin-bottom:6px; text-transform:uppercase;">Status Riwayat</label>
                <select id="trash-edit-status" style="width:100%; height:40px; padding:0 10px; border:1px solid #ccd0d5; border-radius:8px; font-size:13px; font-weight:700; color:#1c1e21; background:#fff; outline:none;">
                    <option value="green">Hijau (Ceklist)</option>
                    <option value="white">Putih (Normal)</option>
                    <option value="gray">Abu-abu (Blokir / Status Warna)</option>
                </select>
            </div>

            <div style="margin-bottom:16px;">
                <label for="trash-edit-origin" style="display:block; font-size:11px; font-weight:700; color:#65676b; margin-bottom:6px; text-transform:uppercase;">Label Asal</label>
                <select id="trash-edit-origin" style="width:100%; height:40px; padding:0 10px; border:1px solid #ccd0d5; border-radius:8px; font-size:13px; font-weight:700; color:#1c1e21; background:#fff; outline:none;">
                    <option value="">Tanpa Label</option>
                    <option value="red">MERAH</option>
                    <option value="blue">BIRU</option>
                    <option value="purple">UNGU</option>
                </select>
            </div>

            <div style="display:flex; flex-direction:column; gap:8px;">
                <button type="button" onclick="saveTrashEdit()" style="width:100%; height:40px; border:none; border-radius:8px; background:#1877f2; color:#fff; font-size:13px; font-weight:800; cursor:pointer;">
                    <i class="fa-solid fa-floppy-disk" style="margin-right:6px;"></i>Simpan Perubahan
                </button>
                <button type="button" onclick="restoreTrashCard()" style="width:100%; height:40px; border:1px solid #28a745; border-radius:8px; background:#e8f8ec; color:#1e7e34; font-size:13px; font-weight:800; cursor:pointer;">
                    <i class="fa-solid fa-rotate-left" style="margin-right:6px;"></i>Restore ke Menu Utama (Normal)
                </button>
            </div>
        </div>
    `;

    modal.addEventListener('click', (e) => {
        if (e.target === modal) window.closeTrashEditModal();
    });

    document.body.appendChild(modal);
    return modal;
}

window.openTrashEditModal = function(key) {
    const data = trashCache[key];
    if (!data) return;

    editingTrashKey = key;
    const modal = ensureTrashEditModal();
    const titleEl = document.getElementById('trash-edit-card-title');
    const statusSelect = document.getElementById('trash-edit-status');
    const originSelect = document.getElementById('trash-edit-origin');

    if (titleEl) titleEl.textContent = data.title || '---';
    if (statusSelect) statusSelect.value = getTrashHistoryStatus(data);
    if (originSelect) originSelect.value = getTrashOriginColor(data) || '';

    modal.style.display = 'flex';
};

window.closeTrashEditModal = function() {
    const modal = document.getElementById('modal-trash-edit');
    if (modal) modal.style.display = 'none';
    editingTrashKey = null;
};

window.saveTrashEdit = async function() {
    if (!editingTrashKey || !trashCache[editingTrashKey]) return;

    const statusSelect = document.getElementById('trash-edit-status');
    const originSelect = document.getElementById('trash-edit-origin');
    const newStatus = statusSelect ? statusSelect.value : 'white';
    const rawOrigin = originSelect ? originSelect.value : '';
    const newOrigin = ORIGIN_COLOR_MAP[rawOrigin] ? rawOrigin : null;

    const existing = trashCache[editingTrashKey];
    const updates = {
        historyStatus: newStatus,
        originColor: newOrigin,
        wasChecked: newStatus === 'green',
        isGrayHistory: newStatus === 'gray',
        isBlocked: newStatus === 'gray' ? !!existing.isBlocked : false
    };

    try {
        await db.ref('shopee_trash/' + editingTrashKey).update(updates);
        window.closeTrashEditModal();
    } catch (e) {
        console.error(e);
    }
};

window.restoreTrashCard = async function() {
    const key = editingTrashKey;
    const source = key ? trashCache[key] : null;
    if (!key || !source) return;

    // Tutup modal edit lebih dulu agar tidak menutupi pop-up konfirmasi showModal
    window.closeTrashEditModal();

    if (await showModal("Restore Kartu", "Kembalikan kartu ini ke Menu Utama dalam kondisi Normal?", "info")) {
        const restoredItem = { ...source };
        delete restoredItem.deletedAt;
        delete restoredItem.historyStatus;
        delete restoredItem.originColor;
        delete restoredItem.wasChecked;
        delete restoredItem.isGrayHistory;
        delete restoredItem.isBlocked;

        restoredItem.isPinned = false;
        restoredItem.pinnedAt = null;
        restoredItem.colorStatus = null;
        restoredItem.colorLabel = null;
        restoredItem.updatedAt = Date.now();

        try {
            await db.ref('linkshopee/' + key).set(restoredItem);
            await db.ref('shopee_trash/' + key).remove();
        } catch (e) {
            console.error(e);
        }
    }
};

function renderTrash() {
    const container = document.getElementById('tools-container');
    const btnPengingat = document.getElementById('tab-btn-tools');
    if (!container) return;
    
    container.innerHTML = "";
    const now = Date.now();
    let hasExpired = false;
    const keys = Object.keys(trashCache);
    
    if (keys.length === 0) {
        container.innerHTML = `
            <div style="text-align: center; color: var(--fb-muted); padding: 30px;">
                <i class="fa-solid fa-box-open" style="font-size: 40px; margin-bottom: 10px;"></i>
                <p>Belum ada kartu Shopee yang dihapus.</p>
            </div>
        `;
        if (btnPengingat) btnPengingat.classList.remove('red-dot');
        return;
    }

    keys.sort((a, b) => (trashCache[b].deletedAt || 0) - (trashCache[a].deletedAt || 0));

    keys.forEach(k => {
        const data = trashCache[k];
        const historyStatus = getTrashHistoryStatus(data);
        const originKey = getTrashOriginColor(data);
        const originCfg = originKey ? ORIGIN_COLOR_MAP[originKey] : null;
        const isGray = historyStatus === 'gray';
        const isExpired = (now - data.deletedAt) > 86400000; 

        if (isExpired && !isGray) hasExpired = true;

        let bg = '#fff';
        let border = 'border:1px solid #e4e6eb;';
        let dateColor = '#8a8d91';
        let iconColor = '#8a8d91';

        if (isGray) {
            // Abu-abu (Diblokir / Dihapus saat status warna): tetap abu-abu walau lewat 24 jam
            bg = '#e9ecef';
            border = 'border:1px solid #adb5bd;';
            dateColor = '#6c757d';
            iconColor = '#6c757d';
        } else if (isExpired) {
            // Hijau & Putih berubah merah jika sudah lewat 24 jam
            bg = '#ffebee';
            border = 'border:1px solid #e41e3f;';
            dateColor = '#e41e3f';
            iconColor = '#e41e3f';
        } else if (historyStatus === 'green') {
            // Dihapus saat ceklist -> Hijau
            bg = '#e8f8ec';
            border = 'border:1px solid #28a745;';
            dateColor = '#1e7e34';
            iconColor = '#28a745';
        }
        
        const wrapper = document.createElement('div');
        wrapper.style.cssText = `display:flex; align-items:center; background:${bg}; ${border} border-radius:10px; padding:12px; margin-bottom:10px; box-shadow:0 2px 4px rgba(0,0,0,0.02); flex-shrink:0;`;

        const originBadge = originCfg
            ? `<span style="background:${originCfg.bg}; color:${originCfg.color}; padding:3px 6px; border-radius:4px; font-size:10px; font-weight:800; letter-spacing:0.3px;">${originCfg.label}</span>`
            : '';
        const pr = data.price ? `<span style="background:#e7f3ff; color:#1877f2; padding:3px 6px; border-radius:4px; font-size:10px; font-weight:800;">${escapeHTML(data.price)}</span>` : '';
        const dsc = data.desc ? `<span style="background:rgba(0,0,0,0.07); color:#52565a; padding:3px 6px; border-radius:4px; font-size:10px; font-weight:700;">${escapeHTML(data.desc)}</span>` : '';
        const tagsHTML = (originBadge || dsc || pr)
            ? `<div style="display:flex; gap:6px; margin-top:5px; flex-wrap:wrap; align-items:center;">${originBadge}${dsc}${pr}</div>`
            : '';

        const urlHTML = data.url ? `
            <div style="font-size:11px; color:#1877f2; margin-top:5px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">
                <i class="fa-solid fa-link" style="font-size:10px; margin-right:4px;"></i>${escapeHTML(data.url)}
            </div>
        ` : '';

        const delDate = new Date(data.deletedAt).toLocaleString('id-ID', {day: 'numeric', month: 'short', hour: '2-digit', minute:'2-digit'});
        const statusPrefix = (isGray && data.isBlocked) ? 'Diblokir' : 'Dihapus';
        const expiredLabel = (!isGray && isExpired) ? ' (> 24 Jam)' : '';

        wrapper.innerHTML = `
            <div style="flex:1; overflow:hidden;">
                <div style="font-weight:800; color:#1c1e21; font-size:14px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">
                    <i class="fa-solid fa-clock-rotate-left" style="color:${iconColor}; margin-right:5px; font-size:12px;"></i> ${escapeHTML(data.title)}
                </div>
                ${tagsHTML}
                ${urlHTML}
                <div style="font-size:9px; color:${dateColor}; font-weight:bold; margin-top:6px;">
                    ${statusPrefix}: ${delDate}${expiredLabel}
                </div>
            </div>
            
            <div style="display:flex; gap:6px; margin-left:10px; flex-shrink:0;">
                <button onclick="openTrashDetail('${k}')" style="background:#e7f3ff; border:none; color:#1877f2; cursor:pointer; width:34px; height:34px; border-radius:6px; display:flex; align-items:center; justify-content:center;" title="Detail Lengkap">
                    <i class="fa-solid fa-info" style="font-size:13px;"></i>
                </button>
                <button onclick="openTrashEditModal('${k}')" style="background:#f0f2f5; border:none; color:#4b4f56; cursor:pointer; width:34px; height:34px; border-radius:6px; display:flex; align-items:center; justify-content:center;" title="Edit Status / Restore">
                    <i class="fa-solid fa-pen" style="font-size:12px;"></i>
                </button>
                <button onclick="deleteTrashPermanent('${k}')" style="background:#fce8e6; border:none; color:#e41e3f; cursor:pointer; width:34px; height:34px; border-radius:6px; display:flex; align-items:center; justify-content:center;" title="Hapus Permanen">
                    <i class="fa-solid fa-trash" style="font-size:13px;"></i>
                </button>
            </div>
        `;
        container.appendChild(wrapper);
    });

    if (btnPengingat) {
        if (hasExpired) btnPengingat.classList.add('red-dot');
        else btnPengingat.classList.remove('red-dot');
    }
}

window.openTrashDetail = function(key) {
    const data = trashCache[key];
    const modal = document.getElementById('modal-trash-detail');
    const body = document.getElementById('trash-detail-body');
    if (!data || !modal || !body) return;

    const fields = [
        { key: 'title', label: 'Nama', value: data.title },
        { key: 'desc', label: 'Nomor', value: data.desc },
        { key: 'price', label: 'Harga', value: data.price },
        { key: 'url', label: 'Link', value: data.url }
    ];

    body.innerHTML = '';

    fields.forEach(item => {
        if (item.value !== undefined && item.value !== null && String(item.value).trim() !== '') {
            const row = document.createElement('div');
            row.style.cssText = 'display:flex; align-items:center; justify-content:space-between; gap:10px; background:#f8f9fa; border:1px solid #e4e6eb; border-radius:8px; padding:10px 12px;';
            row.innerHTML = `
                <div style="flex:1; overflow:hidden;">
                    <div style="font-size:10px; font-weight:700; color:#65676b; text-transform:uppercase; margin-bottom:3px;">${item.label}</div>
                    <div style="font-size:13px; font-weight:600; color:#1c1e21; word-break:break-all; white-space:pre-wrap;">${escapeHTML(item.value)}</div>
                </div>
                <button type="button" onclick="copyTrashField('${key}', '${item.key}', this)" style="background:#e7f3ff; border:none; color:#1877f2; cursor:pointer; width:36px; height:36px; border-radius:6px; display:flex; align-items:center; justify-content:center; flex-shrink:0;" title="Salin ${item.label}">
                    <i class="fa-solid fa-copy" style="font-size:14px;"></i>
                </button>
            `;
            body.appendChild(row);
        }
    });

    modal.classList.add('active');
};

window.copyTrashField = function(key, field, btnElement) {
    const data = trashCache[key];
    if (!data || data[field] === undefined || data[field] === null) return;

    copyTextFallback(String(data[field]));

    if (btnElement) {
        const originalHTML = btnElement.innerHTML;
        btnElement.style.background = '#e6f4ea';
        btnElement.style.color = '#31a24c';
        btnElement.innerHTML = '<i class="fa-solid fa-check" style="font-size:14px;"></i>';
        setTimeout(() => {
            btnElement.style.background = '#e7f3ff';
            btnElement.style.color = '#1877f2';
            btnElement.innerHTML = originalHTML;
        }, 1200);
    }
};

window.deleteTrashPermanent = async function(key) {
    if (await showModal("Hapus Permanen", "Yakin ingin menghapus kartu ini secara permanen dari database?", "danger")) {
        db.ref('shopee_trash/' + key).remove();
    }
};
