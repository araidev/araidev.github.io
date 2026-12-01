import { db } from './firebase.js';
import { showModal, closeModal } from './ui.js';

let selectedNoteKey = null; 
let currentNoteRaw = ""; 
let isEditingNote = false;

// ==========================================
// VARIABEL LAYER AKTIF & LOCK (DARI LOCALSTORAGE)
// ==========================================
let currentLayer = localStorage.getItem('notes_active_layer') || "Catatan_A"; 
let isLayerLocked = localStorage.getItem('notes_layer_locked') === 'true';

// ==========================================
// FITUR STATISTIK
// ==========================================
let currentStatsRef = null;
let statsData = { total: 0, saved: 0, deleted: 0 }; 

function getTodayWIB() {
    const d = new Date();
    const wibTime = new Date(d.getTime() + (d.getTimezoneOffset() * 60000) + (3600000 * 7));
    return `${wibTime.getFullYear()}-${String(wibTime.getMonth() + 1).padStart(2, '0')}-${String(wibTime.getDate()).padStart(2, '0')}`;
}

function getStatsPath() { return `notes_stats/${currentLayer}/${getTodayWIB()}`; }

function incrementStat(type) { 
    try { db.ref(getStatsPath()).child(type).transaction((val) => (val || 0) + 1); } catch (e) {} 
}

async function resetStatsManual() {
    const layerName = currentLayer.replace('_', ' '); 
    if (await showModal("Reset Statistik", `Hapus data simpan & hapus hari ini di ${layerName} menjadi 0?`, "danger")) {
        try { await db.ref(getStatsPath()).update({ saved: 0, deleted: 0 }); } catch (e) {}
    }
}

function syncStats() {
    try {
        const path = getStatsPath();
        if (currentStatsRef) currentStatsRef.off(); 
        currentStatsRef = db.ref(path);
        currentStatsRef.on('value', snap => {
            const d = snap.val() || { saved: 0, deleted: 0 };
            statsData.saved = d.saved || 0;
            statsData.deleted = d.deleted || 0;
            updateStatsUI(); 
        });
    } catch (e) {}
}

function updateStatsUI() {
    const statsContainer = document.getElementById('note-stats-container');
    if (!statsContainer) return;

    statsContainer.style.cssText = `background: #f8f9fa; border: 1px solid #e4e6eb; border-radius: 6px; padding: 10px 12px; display: flex; align-items: center; justify-content: space-around; box-shadow: 0 1px 2px rgba(0,0,0,0.02); margin-bottom: 15px;`;
    
    statsContainer.innerHTML = `
        <div style="display:flex; flex-direction:column; align-items:center; color:#65676B;">
            <div style="display:flex; align-items:center; gap:4px; font-weight:900; color:#1877f2; font-size:14px;"><i class="fa-solid fa-folder"></i> <span>${statsData.total}</span></div>
            <span style="font-size:9px; font-weight:bold; opacity:0.7; text-transform:uppercase; margin-top:2px;">Total</span>
        </div>
        <div style="width: 1px; height: 24px; background: #ccd0d5;"></div>
        <div style="display:flex; flex-direction:column; align-items:center; color:#65676B;">
            <div style="display:flex; align-items:center; gap:4px; font-weight:900; color:#2ecc71; font-size:14px;"><i class="fa-solid fa-floppy-disk"></i> <span>${statsData.saved}</span></div>
            <span style="font-size:9px; font-weight:bold; opacity:0.7; text-transform:uppercase; margin-top:2px;">Disimpan</span>
        </div>
        <div style="width: 1px; height: 24px; background: #ccd0d5;"></div>
        <div style="display:flex; flex-direction:column; align-items:center; color:#65676B;">
            <div style="display:flex; align-items:center; gap:4px; font-weight:900; color:#e74c3c; font-size:14px;"><i class="fa-solid fa-trash"></i> <span>${statsData.deleted}</span></div>
            <span style="font-size:9px; font-weight:bold; opacity:0.7; text-transform:uppercase; margin-top:2px;">Dihapus</span>
        </div>
        <div style="width: 1px; height: 24px; background: #ccd0d5;"></div>
        <button id="btn-reset-stat" style="width: 28px; height: 28px; border: none; background: #e4e6eb; border-radius: 50%; display: flex; align-items: center; justify-content: center; cursor: pointer; transition: 0.2s;" title="Reset Hari Ini">
            <i class="fas fa-sync-alt" style="font-size: 11px; color: #65676B;"></i>
        </button>
    `;

    const btnReset = statsContainer.querySelector('#btn-reset-stat');
    btnReset.onclick = (e) => { e.preventDefault(); e.stopPropagation(); resetStatsManual(); };
}

// ==========================================
// KENDALI LAYER & GEMBOK (SINKRON DENGAN COUNT)
// ==========================================
export function changeLayer(val) {
    if (isLayerLocked) {
        const layerSelector = document.getElementById('layer-selector');
        const trashSelector = document.getElementById('trash-layer-selector');
        if (layerSelector) layerSelector.value = currentLayer;
        if (trashSelector) trashSelector.value = currentLayer;
        return;
    }

    currentLayer = val;
    localStorage.setItem('notes_active_layer', currentLayer);

    const layerSelector = document.getElementById('layer-selector');
    const trashSelector = document.getElementById('trash-layer-selector');
    if (layerSelector) layerSelector.value = currentLayer;
    if (trashSelector) trashSelector.value = currentLayer;

    syncNotes();
    syncStats();
    if (typeof window.syncTrashCount === 'function') {
        window.syncTrashCount(currentLayer);
    }
}
window.changeLayer = changeLayer;

export function toggleLayerLock() {
    isLayerLocked = !isLayerLocked;
    localStorage.setItem('notes_layer_locked', isLayerLocked);
    applyLayerLockState();
}
window.toggleLayerLock = toggleLayerLock;

function applyLayerLockState() {
    const layerSelector = document.getElementById('layer-selector');
    const trashSelector = document.getElementById('trash-layer-selector');
    const lockBtn = document.getElementById('btn-lock-layer');

    [layerSelector, trashSelector].forEach(sel => {
        if (!sel) return;
        if (isLayerLocked) {
            sel.disabled = true;
            sel.style.background = '#f0f2f5';
            sel.style.cursor = 'not-allowed';
        } else {
            sel.disabled = false;
            sel.style.background = 'white';
            sel.style.cursor = 'pointer';
        }
    });

    if (!lockBtn) return;

    if (isLayerLocked) {
        lockBtn.innerHTML = '<i class="fa-solid fa-lock"></i>';
        lockBtn.style.color = '#e74c3c'; 
        lockBtn.style.background = '#fadbd8'; 
    } else {
        lockBtn.innerHTML = '<i class="fa-solid fa-unlock"></i>';
        lockBtn.style.color = '#65676b';
        lockBtn.style.background = '#e4e6eb';
    }
}

// ==========================================
// CORE FUNCTIONS NOTES
// ==========================================
let currentNotesRef = null; 

document.addEventListener('DOMContentLoaded', () => { 
    const layerSelector = document.getElementById('layer-selector');
    const trashSelector = document.getElementById('trash-layer-selector');
    
    if (layerSelector) layerSelector.value = currentLayer;
    if (trashSelector) trashSelector.value = currentLayer;
    applyLayerLockState();

    syncNotes(); 
    syncStats();
    if (typeof window.syncTrashCount === 'function') {
        window.syncTrashCount(currentLayer);
    }
});

function getNotesPath() { return `notes/${currentLayer}`; }

function formatDate(ts) {
    if(!ts) return "---"; const d = new Date(ts);
    return `${['Ming', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'][d.getDay()]}, ${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getFullYear()).slice(-2)} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function autoLinkText(text) { return text.replace(/(https?:\/\/[^\s]+)/g, url => `<a href="${url}" target="_blank" class="text-link" onclick="event.stopPropagation()">${url}</a>`); }
function escapeHTML(str) { return !str ? "" : str.replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' }[m])); }

function syncNotes() {
    const path = getNotesPath(); 
    
    // Matikan koneksi lama agar tidak bertumpuk
    if (currentNotesRef) { currentNotesRef.off(); }
    
    // KOSONGKAN LAYAR TERLEBIH DAHULU SAAT PINDAH LAYER
    const grid = document.getElementById('notes-grid'); 
    if (grid) {
        grid.style.display = 'block';
        grid.innerHTML = '<div style="text-align:center; padding:30px; color:#888; font-size:12px;"><i class="fas fa-spinner fa-spin"></i> Memuat catatan...</div>';
    }
    
    currentNotesRef = db.ref(path);
    currentNotesRef.orderByChild('timestamp').on('value', snap => {
        statsData.total = snap.numChildren();
        updateStatsUI();
        
        if(!grid) return;
        
        // Kembalikan ke mode grid
        grid.style.display = 'flex'; 
        grid.style.flexDirection = 'column'; 
        grid.style.gap = '8px'; 
        grid.innerHTML = ''; 
        
        let items = [];
        snap.forEach(child => { items.push({ key: child.key, ...child.val() }); });

        // Tampilkan pesan jika layer masih kosong
        if (items.length === 0) {
            grid.style.display = 'block';
            grid.innerHTML = '<div style="text-align:center; padding:30px; color:#ccc; font-size:12px; font-weight:bold;">Belum ada catatan di layer ini.</div>';
            return;
        }

        const borderColors = ['#1877F2', '#2ECC71', '#E74C3C', '#F1C40F', '#9B59B6', '#E67E22'];

        items.reverse().forEach((d, index) => {
            const card = document.createElement('div'); card.className = 'note-card'; 
            const cardColor = borderColors[index % borderColors.length];
            
            card.style.cssText = `background: #ffffff; border: 1px solid #cdd0d4; border-left: 5px solid ${cardColor}; border-radius: 6px; padding: 10px; display: flex; flex-direction: column; cursor: pointer; box-shadow: 0 1px 2px rgba(0,0,0,0.04); height: 100px; flex-shrink: 0;`;

            card.onclick = () => {
                selectedNoteKey = d.key; currentNoteRaw = d.content;
                const layerName = currentLayer.replace('_', ' ');
                document.getElementById('view-tag').innerText = `${layerName} | ` + formatDate(d.timestamp);
                
                document.getElementById('view-title').innerText = d.title;
                document.getElementById('view-content').innerHTML = autoLinkText(escapeHTML(d.content));
                document.getElementById('modal-note-view').classList.add('active');
                document.documentElement.style.overflow = 'hidden'; document.body.style.overflow = 'hidden'; 
            };

            const titleStr = escapeHTML(d.title) || 'Untitled';
            const previewStr = escapeHTML(d.content);

            card.innerHTML = `
                <div style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 4px;">
                    <div style="font-weight: 600; color: #1c1e21; font-size: 13px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; padding-right: 10px;">${titleStr}</div>
                    <button class="btn-copy-card" style="border: none; background: transparent; cursor: pointer; color: #65676B; padding: 2px;"><i class="far fa-copy"></i></button>
                </div>
                <div style="color: #65676B; font-size: 11px; line-height: 1.4; flex-grow: 1; overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical;">${previewStr}</div>
                <div style="font-size: 9px; color: #8a8d91; text-align: right; border-top: 1px solid #e4e6eb; padding-top: 6px; margin-top: 6px;">
                    <i class="far fa-clock" style="margin-right: 3px;"></i>${formatDate(d.timestamp)}
                </div>
            `;
            
            const copyBtn = card.querySelector('.btn-copy-card');
            copyBtn.onclick = (e) => {
                e.stopPropagation();
                navigator.clipboard.writeText(d.content).then(() => {
                    const icon = copyBtn.querySelector('i');
                    icon.className = 'fas fa-check'; icon.style.color = '#2ecc71'; 
                    setTimeout(() => { icon.className = 'far fa-copy'; icon.style.color = '#65676B'; }, 1500);
                });
            };
            grid.appendChild(card);
        });
    });
}

export function openNoteModal() {
    isEditingNote = false; 
    document.getElementById('note-title').value = ""; document.getElementById('note-content').value = "";
    document.getElementById('modal-note-form').classList.add('active');
    document.documentElement.style.overflow = 'hidden'; document.body.style.overflow = 'hidden'; 
}
window.openNoteModal = openNoteModal;

export async function saveNote() {
    let t = document.getElementById('note-title').value.trim(); 
    const c = document.getElementById('note-content').value;
    if(!c) return showModal("Peringatan", "Konten tidak boleh kosong!", "alert");
    
    const path = getNotesPath(); 
    try {
        const snapshot = await db.ref(path).once('value');
        let usedNumbers = new Set();
        let isDuplicate = false;

        snapshot.forEach(child => {
            if (isEditingNote && child.key === selectedNoteKey) return; 
            if (child.val().content === c) isDuplicate = true;
            let titleStr = child.val().title;
            if (titleStr && /^\d+$/.test(titleStr.toString().trim())) usedNumbers.add(parseInt(titleStr.toString().trim()));
        });

        if (isDuplicate) {
            const confirm = await showModal("Teks Duplikat", "Catatan dengan teks yang sama persis sudah ada. Tetap simpan?", "confirm");
            if (!confirm) return;
        }

        if(!t) {
            let nextNum = 1; while (usedNumbers.has(nextNum)) { nextNum++; }
            t = nextNum.toString();
        }
        executeNoteSave(t, c, path);
    } catch (e) { showModal("Gagal", "Gagal menghubungi database.", "alert"); }
}

function executeNoteSave(title, content, path) {
    const data = { title: title, content: content, timestamp: Date.now() };
    const req = (isEditingNote && selectedNoteKey) ? db.ref(`${path}/${selectedNoteKey}`).update(data) : db.ref(path).push(data);
    req.then(() => { closeModal('modal-note-form'); if (!isEditingNote) incrementStat('saved'); }).catch(() => showModal("Gagal", "Akses Ditolak.", "alert"));
}

export function editNote() {
    closeModal('modal-note-view'); isEditingNote = true;
    document.getElementById('note-title').value = document.getElementById('view-title').innerText;
    document.getElementById('note-content').value = currentNoteRaw;
    document.getElementById('modal-note-form').classList.add('active');
    document.documentElement.style.overflow = 'hidden'; document.body.style.overflow = 'hidden';
}
window.editNote = editNote;

export async function deleteNote() {
    if(await showModal("Hapus Catatan", "Yakin ingin menghapus catatan ini?", "danger")) {
        db.ref(`${getNotesPath()}/${selectedNoteKey}`).remove().then(() => {
            incrementStat('deleted'); closeModal('modal-note-view');
        });
    }
}
window.deleteNote = deleteNote;

export function copyNoteContent(btn) {
    navigator.clipboard.writeText(currentNoteRaw); const originalHTML = btn.innerHTML;
    btn.innerHTML = '<i class="fas fa-check"></i> Tersalin'; setTimeout(() => { btn.innerHTML = originalHTML; }, 1500);
}
window.copyNoteContent = copyNoteContent;
