import { db } from './firebase.js';
import { showModal } from './ui.js';

let trashCache = {};
let currentCountRef = null;
let currentCountCallback = null;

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

function isTrashCardGray(data) {
    if (!data) return false;
    if (data.isBlocked === true || data.isGrayHistory === true) return true;
    if (data.wasChecked === true || data.isGrayHistory === false) return false;
    if (data.colorStatus) return true;
    if (typeof data.isPinned === 'boolean') return !data.isPinned;
    return !data.pinnedAt;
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
        const isGray = isTrashCardGray(data);
        const isExpired = (now - data.deletedAt) > 86400000; 
        if (isExpired && !isGray) hasExpired = true;

        let bg = '#fff';
        let border = 'border:1px solid #e4e6eb;';
        let dateColor = '#8a8d91';

        if (isGray) {
            // Kartu dihapus tanpa ceklist / diblokir: tetap abu-abu walau lewat 24 jam
            bg = '#e9ecef';
            border = 'border:1px solid #adb5bd;';
            dateColor = '#6c757d';
        } else if (isExpired) {
            bg = '#ffebee';
            border = 'border:1px solid #e41e3f;';
            dateColor = '#e41e3f';
        }
        
        const wrapper = document.createElement('div');
        wrapper.style.cssText = `display:flex; align-items:center; background:${bg}; ${border} border-radius:10px; padding:12px; margin-bottom:10px; box-shadow:0 2px 4px rgba(0,0,0,0.02); flex-shrink:0;`;

        const pr = data.price ? `<span style="background:#e7f3ff; color:#1877f2; padding:3px 6px; border-radius:4px; font-size:10px; font-weight:800;">${escapeHTML(data.price)}</span>` : '';
        const dsc = data.desc ? `<span style="background:rgba(0,0,0,0.07); color:#52565a; padding:3px 6px; border-radius:4px; font-size:10px; font-weight:700;">${escapeHTML(data.desc)}</span>` : '';
        const tagsHTML = (dsc || pr) ? `<div style="display:flex; gap:6px; margin-top:5px; flex-wrap:wrap;">${dsc}${pr}</div>` : '';

        const urlHTML = data.url ? `
            <div style="font-size:11px; color:#1877f2; margin-top:5px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">
                <i class="fa-solid fa-link" style="font-size:10px; margin-right:4px;"></i>${escapeHTML(data.url)}
            </div>
        ` : '';

        const delDate = new Date(data.deletedAt).toLocaleString('id-ID', {day: 'numeric', month: 'short', hour: '2-digit', minute:'2-digit'});
        const statusPrefix = data.isBlocked ? 'Diblokir' : 'Dihapus';
        const expiredLabel = (!isGray && isExpired) ? ' (> 24 Jam)' : '';

        wrapper.innerHTML = `
            <div style="flex:1; overflow:hidden;">
                <div style="font-weight:800; color:#1c1e21; font-size:14px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">
                    <i class="fa-solid fa-clock-rotate-left" style="color:#6c757d; margin-right:5px; font-size:12px;"></i> ${escapeHTML(data.title)}
                </div>
                ${tagsHTML}
                ${urlHTML}
                <div style="font-size:9px; color:${dateColor}; font-weight:bold; margin-top:6px;">
                    ${statusPrefix}: ${delDate}${expiredLabel}
                </div>
            </div>
            
            <div style="display:flex; gap:6px; margin-left:10px; flex-shrink:0;">
                <button onclick="openTrashDetail('${k}')" style="background:#e7f3ff; border:none; color:#1877f2; cursor:pointer; width:36px; height:36px; border-radius:6px; display:flex; align-items:center; justify-content:center;" title="Detail Lengkap">
                    <i class="fa-solid fa-info" style="font-size:14px;"></i>
                </button>
                <button onclick="deleteTrashPermanent('${k}')" style="background:#fce8e6; border:none; color:#e41e3f; cursor:pointer; width:36px; height:36px; border-radius:6px; display:flex; align-items:center; justify-content:center;" title="Hapus Permanen">
                    <i class="fa-solid fa-trash" style="font-size:14px;"></i>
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
