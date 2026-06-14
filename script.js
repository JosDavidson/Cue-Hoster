// ═══════════════════════════════════════════════
//  Firebase Configuration
// ═══════════════════════════════════════════════
const firebaseConfig = {
    apiKey: "AIzaSyBfNuoS8Z0hL4yUZrk6R4-dXINCv9v_wAE",
    authDomain: "cue-5apr26.firebaseapp.com",
    databaseURL: "https://cue-5apr26-default-rtdb.firebaseio.com",
    projectId: "cue-5apr26",
    storageBucket: "cue-5apr26.firebasestorage.app",
    messagingSenderId: "545006876630",
    appId: "1:545006876630:web:cf1b6af846b0518a221677",
    measurementId: "G-LWL062MC4T"
};

firebase.initializeApp(firebaseConfig);
const db = firebase.database();

function sendCommand(action, payload = {}) {
    db.ref('projectorCommand').set({
        action,
        ...payload,
        timestamp: Date.now()
    }).catch(error => {
        console.error("Firebase update failed:", error);
        showToast("Error connecting to database");
    });
}

// ═══════════════════════════════════════════════
//  State
// ═══════════════════════════════════════════════
let currentData = [];
let slideBlocks = [];
let currentPageIndex = -1;
let currentSlideIndex = -1;
let currentFontSize = 5.0; // vw
let stagedContent = null;  // content staged in preview but not yet live
let editingPageId = null;
let deletedPages = [];

// Folders State
const DEFAULT_FOLDERS = [
    { id: 'morning', title: 'Morning Service', isDefault: true },
    { id: 'evening', title: 'Evening Service', isDefault: true },
    { id: 'week1', title: 'Week 1 Service', isDefault: true },
    { id: 'week3', title: 'Week 3 Service', isDefault: true }
];
let customFolders = [];
let expandedFolders = {
    morning: false,
    evening: false,
    week1: false,
    week3: false
};

function getFolders() {
    return [...DEFAULT_FOLDERS, ...customFolders];
}

// ═══════════════════════════════════════════════
//  DOM References
// ═══════════════════════════════════════════════
const pageListEl            = document.getElementById('pageList');
const slideListEl           = document.getElementById('slideList');
const searchInput           = document.getElementById('searchInput');
const currentPageTitle      = document.getElementById('currentPageTitle');
const livePreviewContent    = document.getElementById('livePreviewContent');
const stagedPreviewContent  = document.getElementById('stagedPreviewContent');
const openProjectorBtn      = document.getElementById('openProjectorBtn');
const clearProjectorBtn2    = document.getElementById('clearProjectorBtn2');
const goLiveBtn             = document.getElementById('goLiveBtn');
const toastEl               = document.getElementById('toast');
const decreaseFontBtn       = document.getElementById('decreaseFontBtn');
const increaseFontBtn       = document.getElementById('increaseFontBtn');
const currentFontSizeDisplay= document.getElementById('currentFontSizeDisplay');
const addManualTextBtn      = document.getElementById('addManualTextBtn');
const prevSlideBtn          = document.getElementById('prevSlideBtn');
const nextSlideBtn          = document.getElementById('nextSlideBtn');
const saveSettingsBtn       = document.getElementById('saveSettingsBtn');
const searchOnlineBtn       = document.getElementById('searchOnlineBtn');
const pageActions           = document.getElementById('pageActions');
const editPageBtn           = document.getElementById('editPageBtn');
const deletePageBtn         = document.getElementById('deletePageBtn');

// ═══════════════════════════════════════════════
//  Data Loading
// ═══════════════════════════════════════════════
let rawWorshipMethods = [];

async function loadStaticData() {
    try {
        const response = await fetch('worship_methods.json');
        rawWorshipMethods = await response.json();
        startFirebaseSync();
    } catch (error) {
        console.error('Error loading worship methods:', error);
        showToast('Failed to load static content. Ensure worship_methods.json exists.');
    }
}

function syncStateToFirebase() {
    db.ref('church_app_state').set({
        customFolders: customFolders || [],
        expandedFolders: expandedFolders || {},
        customPages: JSON.parse(localStorage.getItem('custom_church_pages') || '[]'),
        folderOverrides: JSON.parse(localStorage.getItem('church_built_in_folder_overrides') || '{}'),
        deletedPages: deletedPages || [],
        pageOrder: JSON.parse(localStorage.getItem('church_page_order') || '[]'),
        settings: JSON.parse(localStorage.getItem('church_projector_settings') || '{}'),
        lastUpdated: Date.now()
    }).catch(error => {
        console.error("Firebase sync failed:", error);
    });
}

function startFirebaseSync() {
    db.ref('church_app_state').on('value', (snapshot) => {
        const state = snapshot.val();
        
        if (!state) {
            // Initial upload to database if completely empty
            syncStateToFirebase();
            return;
        }

        // Apply incoming Firebase state to memory & local storage
        customFolders = state.customFolders || [];
        localStorage.setItem('church_custom_folders', JSON.stringify(customFolders));
        
        expandedFolders = state.expandedFolders || {};
        localStorage.setItem('church_expanded_folders', JSON.stringify(expandedFolders));
        
        deletedPages = state.deletedPages || [];
        localStorage.setItem('church_deleted_pages', JSON.stringify(deletedPages));
        
        const customPages = state.customPages || [];
        localStorage.setItem('custom_church_pages', JSON.stringify(customPages));
        
        const folderOverrides = state.folderOverrides || {};
        localStorage.setItem('church_built_in_folder_overrides', JSON.stringify(folderOverrides));
        
        const pageOrder = state.pageOrder || [];
        localStorage.setItem('church_page_order', JSON.stringify(pageOrder));

        if (state.settings) {
            localStorage.setItem('church_projector_settings', JSON.stringify(state.settings));
            applySettingsToNavbar(state.settings);
        }

        rebuildData();
    });
}

function rebuildData() {
    if (rawWorshipMethods.length === 0) return;

    // Process raw static pages
    let processedData = rawWorshipMethods.map(item => {
        const rawSlides = item.content.split(/\n\s*\n/);
        const slides = rawSlides.filter(s => s.trim().length > 0).map(s => s.trim());

        let titleEn = item.title_en || '';
        let subtitle = '';
        if (slides.length > 0) {
            subtitle = slides[0].split('\n')[0].substring(0, 50);
        }
        
        let title = titleEn && titleEn !== "Worship Content" ? titleEn : `Page ${item.page}`;

        // Map built-in page ranges to default folders
        let folderId = null;
        const pNum = item.page;
        if (pNum >= 1 && pNum <= 20) folderId = 'morning';
        else if (pNum >= 21 && pNum <= 28) folderId = 'evening';
        else if (pNum >= 29 && pNum <= 74) folderId = 'week1';
        else if (pNum >= 75 && pNum <= 87) folderId = 'week3';

        return {
            id: item.page,
            title: title,
            subtitle: subtitle,
            title_en: titleEn,
            folderId: folderId,
            slides: slides.length > 0 ? slides : [item.content.trim()]
        };
    });

    // Merge custom pages from synced state
    const savedCustomPages = localStorage.getItem('custom_church_pages');
    if (savedCustomPages) {
        const parsedCustom = JSON.parse(savedCustomPages);
        currentData = [...parsedCustom, ...processedData];
    } else {
        currentData = processedData;
    }

    // Apply built-in folder overrides
    const savedOverrides = localStorage.getItem('church_built_in_folder_overrides');
    if (savedOverrides) {
        const overrides = JSON.parse(savedOverrides);
        currentData.forEach(page => {
            if (overrides[page.id] !== undefined) {
                page.folderId = overrides[page.id];
            }
        });
    }

    // Apply deleted pages
    const savedDeleted = localStorage.getItem('church_deleted_pages');
    if (savedDeleted) {
        deletedPages = JSON.parse(savedDeleted);
    }
    currentData = currentData.filter(p => !deletedPages.includes(p.id));

    // Apply saved custom order if exists
    const savedOrder = localStorage.getItem('church_page_order');
    if (savedOrder) {
        const orderArr = JSON.parse(savedOrder);
        currentData.sort((a, b) => {
            const idxA = orderArr.indexOf(a.id);
            const idxB = orderArr.indexOf(b.id);
            if (idxA === -1 && idxB === -1) return 0;
            if (idxA === -1) return 1;
            if (idxB === -1) return -1;
            return idxA - idxB;
        });
    }

    // Safely preserve page selection by ID
    const activeId = currentPageIndex !== -1 && currentData[currentPageIndex] ? currentData[currentPageIndex].id : null;

    renderPageList(currentData);

    if (activeId !== null) {
        const newIndex = currentData.findIndex(p => p.id === activeId);
        if (newIndex !== -1) {
            currentPageIndex = newIndex;
            const pageItems = document.querySelectorAll('.page-item');
            pageItems.forEach((item) => {
                if (+item.dataset.index === newIndex) {
                    item.classList.add('active');
                } else {
                    item.classList.remove('active');
                }
            });
        } else {
            resetControlPanel();
        }
    }
}

// ═══════════════════════════════════════════════
//  Drag & Drop State
// ═══════════════════════════════════════════════
let dragStartIndex = null;

function saveOrder() {
    const order = currentData.map(p => p.id);
    localStorage.setItem('church_page_order', JSON.stringify(order));
    syncStateToFirebase();
}

function handleDragStart(e) {
    dragStartIndex = +this.dataset.index;
    this.classList.add('dragging');
    e.dataTransfer.effectAllowed = 'move';
}

function handleDragOver(e) {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
}

function handleDragEnter(e) {
    this.classList.add('drag-over');
}

function handleDragLeave(e) {
    this.classList.remove('drag-over');
}

function savePageFolder(pageId, folderId) {
    const pageObj = currentData.find(p => p.id === pageId);
    if (!pageObj) return;
    
    pageObj.folderId = folderId;
    
    if (typeof pageId === 'string' && pageId.startsWith('custom_')) {
        let customArr = JSON.parse(localStorage.getItem('custom_church_pages') || '[]');
        const idx = customArr.findIndex(p => p.id === pageId);
        if (idx !== -1) {
            customArr[idx].folderId = folderId;
            localStorage.setItem('custom_church_pages', JSON.stringify(customArr));
        }
    } else {
        let overrides = JSON.parse(localStorage.getItem('church_built_in_folder_overrides') || '{}');
        overrides[pageId] = folderId;
        localStorage.setItem('church_built_in_folder_overrides', JSON.stringify(overrides));
    }
    syncStateToFirebase();
}

function handleDrop(e) {
    e.stopPropagation();
    const dragEndIndex = +this.dataset.index;
    
    if (dragStartIndex !== null && dragStartIndex !== dragEndIndex) {
        // Save current active page ID to restore selection
        const activeId = currentPageIndex !== -1 && currentData[currentPageIndex] ? currentData[currentPageIndex].id : null;
        
        const draggedPage = currentData[dragStartIndex];
        const targetPage = currentData[dragEndIndex];
        
        if (draggedPage && targetPage && draggedPage.folderId !== targetPage.folderId) {
            savePageFolder(draggedPage.id, targetPage.folderId);
            if (targetPage.folderId) {
                expandedFolders[targetPage.folderId] = true;
                localStorage.setItem('church_expanded_folders', JSON.stringify(expandedFolders));
            }
        }

        const movedItem = currentData.splice(dragStartIndex, 1)[0];
        currentData.splice(dragEndIndex, 0, movedItem);
        
        renderPageList(currentData);
        
        if (activeId !== null) {
            const newIndex = currentData.findIndex(p => p.id === activeId);
            if (newIndex !== -1) selectPage(newIndex);
        }
        
        saveOrder();
    }
    return false;
}

function handleDragEnd(e) {
    this.classList.remove('dragging');
    document.querySelectorAll('.page-item').forEach(item => item.classList.remove('drag-over'));
}

// ═══════════════════════════════════════════════
//  Render Page List & Folders
// ═══════════════════════════════════════════════
function renderPageList(data) {
    pageListEl.innerHTML = '';
    const term = searchInput.value.trim().toLowerCase();
    
    if (term) {
        // Render search results as a flat list
        data.forEach((page, index) => {
            const matches = page.title.toLowerCase().includes(term) ||
                (page.subtitle && page.subtitle.toLowerCase().includes(term)) ||
                (page.title_en && page.title_en.toLowerCase().includes(term)) ||
                page.slides.some(s => s.toLowerCase().includes(term));
                
            if (matches) {
                const li = document.createElement('li');
                li.className = 'page-item';
                if (currentPageIndex === index) {
                    li.classList.add('active');
                }
                li.innerHTML = `
                    <div class="page-title-main">${page.title}</div>
                    ${page.subtitle ? `<div class="page-title-sub">${page.subtitle}</div>` : ''}
                `;
                li.onclick = () => selectPage(index);
                pageListEl.appendChild(li);
            }
        });
        return;
    }

    // Normal folder view
    const folders = getFolders();
    
    // Render each folder
    folders.forEach(folder => {
        const folderLi = document.createElement('li');
        folderLi.className = 'folder-item';
        
        const isExpanded = !!expandedFolders[folder.id];
        
        folderLi.innerHTML = `
            <div class="folder-header" data-folder-id="${folder.id}">
                <span class="folder-toggle-icon">${isExpanded ? '▼' : '▶'}</span>
                <svg class="folder-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"></path>
                </svg>
                <span class="folder-title" style="flex:1; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${folder.title}</span>
                ${!folder.isDefault ? `
                    <div class="folder-actions" style="display:flex; gap:4px; margin-left: 8px;" onclick="event.stopPropagation();">
                        <button class="icon-btn folder-action-btn" onclick="openFolderEditModal('${folder.id}')" title="Rename Folder" style="padding: 2px; line-height: 0.5; border:none; background:none;">
                            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path></svg>
                        </button>
                        <button class="icon-btn folder-action-btn" onclick="deleteFolder('${folder.id}')" title="Delete Folder" style="padding: 2px; line-height: 0.5; border:none; background:none; color: var(--danger);">
                            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>
                        </button>
                    </div>
                ` : ''}
            </div>
        `;
        
        const headerEl = folderLi.querySelector('.folder-header');
        headerEl.addEventListener('click', () => toggleFolder(folder.id));
        
        // Drag and Drop onto Folder Header
        headerEl.addEventListener('dragover', (e) => {
            e.preventDefault();
            e.dataTransfer.dropEffect = 'move';
        });
        
        headerEl.addEventListener('dragenter', function(e) {
            e.preventDefault();
            this.classList.add('drag-over');
        });
        
        headerEl.addEventListener('dragleave', function(e) {
            this.classList.remove('drag-over');
        });
        
        headerEl.addEventListener('drop', function(e) {
            e.preventDefault();
            e.stopPropagation();
            this.classList.remove('drag-over');
            
            if (dragStartIndex !== null && currentData[dragStartIndex]) {
                const draggedPage = currentData[dragStartIndex];
                const targetFolderId = this.dataset.folderId;
                
                savePageFolder(draggedPage.id, targetFolderId);
                
                expandedFolders[targetFolderId] = true;
                localStorage.setItem('church_expanded_folders', JSON.stringify(expandedFolders));
                
                showToast(`Moved "${draggedPage.title}" to "${folder.title}"`);
                renderPageList(currentData);
            }
        });
        
        if (isExpanded) {
            const pagesUl = document.createElement('ul');
            pagesUl.className = 'folder-pages';
            
            let count = 0;
            data.forEach((page, index) => {
                if (page.folderId === folder.id) {
                    const li = createPageItem(page, index);
                    pagesUl.appendChild(li);
                    count++;
                }
            });
            
            if (count === 0) {
                const emptyLi = document.createElement('li');
                emptyLi.style.cssText = 'padding:6px 14px; color:var(--text-dim); font-size:0.75rem;';
                emptyLi.textContent = 'Empty Folder';
                pagesUl.appendChild(emptyLi);
            }
            
            folderLi.appendChild(pagesUl);
        }
        
        pageListEl.appendChild(folderLi);
    });
    
    // Render unassigned pages at the bottom
    const folderIds = folders.map(f => f.id);
    data.forEach((page, index) => {
        if (!page.folderId || !folderIds.includes(page.folderId)) {
            const li = createPageItem(page, index);
            pageListEl.appendChild(li);
        }
    });

    // Handle dragging a page and dropping it outside of folders (onto empty sidebar list space)
    pageListEl.addEventListener('dragover', (e) => {
        e.preventDefault();
    });
    pageListEl.addEventListener('drop', (e) => {
        if (e.target === pageListEl) {
            e.preventDefault();
            if (dragStartIndex !== null && currentData[dragStartIndex]) {
                const draggedPage = currentData[dragStartIndex];
                if (draggedPage.folderId !== null) {
                    savePageFolder(draggedPage.id, null);
                    showToast(`Moved "${draggedPage.title}" outside of folders`);
                    renderPageList(currentData);
                }
            }
        }
    });
}

function createPageItem(page, index) {
    const li = document.createElement('li');
    li.className = 'page-item';
    li.draggable = true;
    li.dataset.index = index;
    
    if (currentPageIndex === index) {
        li.classList.add('active');
    }
    
    li.innerHTML = `
        <div class="page-title-main">${page.title}</div>
        ${page.subtitle ? `<div class="page-title-sub">${page.subtitle}</div>` : ''}
    `;
    
    li.addEventListener('dragstart', handleDragStart);
    li.addEventListener('dragover', handleDragOver);
    li.addEventListener('drop', handleDrop);
    li.addEventListener('dragenter', handleDragEnter);
    li.addEventListener('dragleave', handleDragLeave);
    li.addEventListener('dragend', handleDragEnd);
    
    li.onclick = () => selectPage(index);
    return li;
}

function toggleFolder(folderId) {
    expandedFolders[folderId] = !expandedFolders[folderId];
    localStorage.setItem('church_expanded_folders', JSON.stringify(expandedFolders));
    syncStateToFirebase();
    renderPageList(currentData);
}

// ═══════════════════════════════════════════════
//  Page Selection
// ═══════════════════════════════════════════════
function selectPage(index) {
    const page = currentData[index];
    if (page && page.folderId) {
        expandedFolders[page.folderId] = true;
        localStorage.setItem('church_expanded_folders', JSON.stringify(expandedFolders));
        syncStateToFirebase();
    }

    currentPageIndex = index;
    
    // Rerender sidebar to properly show active styles on folders/pages
    renderPageList(currentData);

    if (page) {
        currentPageTitle.textContent = page.title;
        if (pageActions) pageActions.classList.remove('hidden');
        renderSlideList(page.slides);
    }

    // Switch view to content on mobile responsive layouts
    const appContainer = document.querySelector('.app-container');
    if (appContainer) {
        appContainer.classList.remove('view-sidebar');
        appContainer.classList.add('view-content');
    }
}

// ═══════════════════════════════════════════════
//  Render Slide List
// ═══════════════════════════════════════════════
function renderSlideList(slides) {
    slideListEl.innerHTML = '';
    slideBlocks = [];
    currentSlideIndex = -1;

    if (slides.length === 0) {
        slideListEl.innerHTML = `<div class="empty-state"><p>No content on this page.</p></div>`;
        return;
    }

    slides.forEach((slideContent, index) => {
        const div = document.createElement('div');
        div.className = 'slide-block';

        const numDiv = document.createElement('div');
        numDiv.className = 'slide-number';
        numDiv.textContent = index + 1;

        const txtDiv = document.createElement('div');
        txtDiv.className = 'slide-text-content';
        txtDiv.textContent = slideContent;

        div.appendChild(numDiv);
        div.appendChild(txtDiv);
        div.onclick = () => presentSlide(index, slideContent);
        div.ondblclick = () => {
            presentSlide(index, slideContent);
            goLiveBtn.click();
        };

        slideBlocks.push(div);
        slideListEl.appendChild(div);
    });
}

// ═══════════════════════════════════════════════
//  Present Slide
// ═══════════════════════════════════════════════
function presentSlide(index, content) {
    if (currentSlideIndex !== -1 && slideBlocks[currentSlideIndex]) {
        slideBlocks[currentSlideIndex].classList.remove('active');
    }
    currentSlideIndex = index;
    if (slideBlocks[currentSlideIndex]) {
        slideBlocks[currentSlideIndex].classList.add('active');
        slideBlocks[currentSlideIndex].scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }

    // Load into staged preview only — not yet sent to projector
    stagedContent = content;
    stagedPreviewContent.textContent = content;
    goLiveBtn.style.opacity = '1';
    goLiveBtn.style.borderColor = 'var(--accent)';
}

// ═══════════════════════════════════════════════
//  Clear Screen & Control Panel Reset
// ═══════════════════════════════════════════════
function clearScreen() {
    // Only clear the live projection, keeping the active page/slides visible
    if (currentSlideIndex !== -1 && slideBlocks[currentSlideIndex]) {
        slideBlocks[currentSlideIndex].classList.remove('active');
    }
    currentSlideIndex = -1;
    livePreviewContent.innerHTML = '<em>On Screen</em>';
    sendCommand('clear_slide');
}

function resetControlPanel() {
    if (currentSlideIndex !== -1 && slideBlocks[currentSlideIndex]) {
        slideBlocks[currentSlideIndex].classList.remove('active');
    }
    if (currentPageIndex !== -1 && pageListEl.children[currentPageIndex]) {
        pageListEl.children[currentPageIndex].classList.remove('active');
    }
    currentPageIndex = -1;
    currentSlideIndex = -1;
    stagedContent = null;
    currentPageTitle.textContent = 'Select a page to start';
    if (pageActions) pageActions.classList.add('hidden');
    slideListEl.innerHTML = '<div class="empty-state"><p>Select a page from the sidebar to view its content.</p></div>';
    stagedPreviewContent.innerHTML = '<em>Preview panel</em>';
    livePreviewContent.innerHTML = '<em>On Screen</em>';
    goLiveBtn.style.opacity = '';
    goLiveBtn.style.borderColor = '';
    sendCommand('clear_slide');

    // Switch view back to sidebar on mobile responsive layouts
    const appContainer = document.querySelector('.app-container');
    if (appContainer) {
        appContainer.classList.remove('view-content');
        appContainer.classList.add('view-sidebar');
    }
}

// ═══════════════════════════════════════════════
//  Font Size
// ═══════════════════════════════════════════════
function updateFontSize(delta) {
    currentFontSize = Math.min(20, Math.max(2, currentFontSize + delta));
    currentFontSizeDisplay.textContent = currentFontSize.toFixed(1) + 'vw';
    sendCommand('change_font_size', { size: currentFontSize + 'vw' });
}

decreaseFontBtn.addEventListener('click', () => updateFontSize(-0.5));
increaseFontBtn.addEventListener('click', () => updateFontSize(0.5));

// ═══════════════════════════════════════════════
//  Slide Navigation
// ═══════════════════════════════════════════════
prevSlideBtn.addEventListener('click', () => {
    if (currentPageIndex === -1) return;
    const page = currentData[currentPageIndex];
    if (currentSlideIndex > 0) {
        presentSlide(currentSlideIndex - 1, page.slides[currentSlideIndex - 1]);
        goLiveBtn.click(); // Push directly to live
    } else if (currentPageIndex > 0) {
        selectPage(currentPageIndex - 1);
        const prevPage = currentData[currentPageIndex];
        presentSlide(prevPage.slides.length - 1, prevPage.slides[prevPage.slides.length - 1]);
        goLiveBtn.click();
    }
});

nextSlideBtn.addEventListener('click', () => {
    if (currentPageIndex === -1) return;
    const page = currentData[currentPageIndex];
    if (currentSlideIndex < page.slides.length - 1) {
        presentSlide(currentSlideIndex + 1, page.slides[currentSlideIndex + 1]);
        goLiveBtn.click(); // Push directly to live
    } else if (currentPageIndex < currentData.length - 1) {
        selectPage(currentPageIndex + 1);
        presentSlide(0, currentData[currentPageIndex].slides[0]);
        goLiveBtn.click();
    }
});



// ═══════════════════════════════════════════════
//  Search Filter
// ═══════════════════════════════════════════════
// ═══════════════════════════════════════════════
//  Search Filter
// ═══════════════════════════════════════════════
searchInput.addEventListener('input', () => {
    renderPageList(currentData);
});

// ═══════════════════════════════════════════════
//  Open Projector
// ═══════════════════════════════════════════════
openProjectorBtn.addEventListener('click', () => {
    window.open('projector.html', 'ChurchProjector', 'width=1280,height=720,menubar=no,toolbar=no,location=no,status=no');
    showToast('Projector window opened!');
});

// ═══════════════════════════════════════════════
//  Go Live Button
// ═══════════════════════════════════════════════
goLiveBtn.addEventListener('click', () => {
    if (!stagedContent) { showToast('Nothing staged — click a slide first'); return; }
    livePreviewContent.textContent = stagedContent;
    sendCommand('show_slide', { content: stagedContent });
    goLiveBtn.style.opacity = '';
    goLiveBtn.style.borderColor = '';
    showToast('Slide is now live!');
});

// ═══════════════════════════════════════════════
//  Clear Screen Button
// ═══════════════════════════════════════════════
clearProjectorBtn2.addEventListener('click', clearScreen);

// ═══════════════════════════════════════════════
//  Toast
// ═══════════════════════════════════════════════
function showToast(message) {
    toastEl.textContent = message;
    toastEl.classList.remove('hidden');
    setTimeout(() => toastEl.classList.add('hidden'), 3000);
}

// ═══════════════════════════════════════════════
//  Add Custom Text Modal
// ═══════════════════════════════════════════════
const addTextModal      = document.getElementById('addTextModal');
const closeModalBtn     = document.getElementById('closeModalBtn');
const cancelModalBtn    = document.getElementById('cancelModalBtn');
const saveCustomTextBtn = document.getElementById('saveCustomTextBtn');
const customTitleInput  = document.getElementById('customTitle');
const customContentInput= document.getElementById('customContent');

function populateFolderDropdown() {
    const selectEl = document.getElementById('customFolder');
    if (!selectEl) return;
    
    selectEl.innerHTML = '<option value="">-- No Folder --</option>';
    const folders = getFolders();
    folders.forEach(folder => {
        const option = document.createElement('option');
        option.value = folder.id;
        option.textContent = folder.title;
        selectEl.appendChild(option);
    });
}

function openModal() {
    editingPageId = null;
    customTitleInput.value = '';
    customContentInput.value = '';
    
    populateFolderDropdown();
    document.getElementById('customFolder').value = '';

    document.getElementById('addTextModal').querySelector('h3').textContent = 'Add Custom Text';
    addTextModal.classList.remove('hidden');
    setTimeout(() => {
        customTitleInput.focus();
    }, 50);
}

function closeModal() {
    addTextModal.classList.add('hidden');
}

function saveCustomText() {
    const title   = customTitleInput.value.trim() || 'Untitled';
    const content = customContentInput.value.trim();
    if (!content) { showToast('Content cannot be empty'); return; }

    const slides = content.split(/\n\s*\n/).filter(s => s.trim()).map(s => s.trim());
    const folderId = document.getElementById('customFolder').value || null;

    if (editingPageId) {
        let finalPageId = editingPageId;
        if (typeof editingPageId === 'string') {
            const pageObj = currentData.find(p => p.id === editingPageId);
            if (pageObj) {
                pageObj.title = title;
                pageObj.slides = slides;
                pageObj.folderId = folderId;
            }
            let customArr = JSON.parse(localStorage.getItem('custom_church_pages') || '[]');
            const idx = customArr.findIndex(p => p.id === editingPageId);
            if (idx !== -1) {
                customArr[idx].title = title;
                customArr[idx].slides = slides;
                customArr[idx].folderId = folderId;
                localStorage.setItem('custom_church_pages', JSON.stringify(customArr));
            }
            showToast('Page updated successfully!');
        } else {
            const idx = currentData.findIndex(p => p.id === editingPageId);
            if (idx !== -1) {
                deletedPages.push(editingPageId);
                localStorage.setItem('church_deleted_pages', JSON.stringify(deletedPages));
                
                const newPage = { id: 'custom_' + Date.now(), title, slides, folderId };
                finalPageId = newPage.id;
                
                // Replace in-place so it stays in the same position
                currentData[idx] = newPage;
                
                let customArr = JSON.parse(localStorage.getItem('custom_church_pages') || '[]');
                customArr.push(newPage);
                localStorage.setItem('custom_church_pages', JSON.stringify(customArr));
                showToast('Page updated in position!');
            }
        }
        
        renderPageList(currentData);
        saveOrder();

        const newIndex = currentData.findIndex(p => p.id === finalPageId);
        if (newIndex !== -1) {
            selectPage(newIndex);
        }
        closeModal();
    } else {
        const newPage = { id: 'custom_' + Date.now(), title, slides, folderId };
        currentData.unshift(newPage);
        const savedCustomPages = localStorage.getItem('custom_church_pages');
        let customArr = savedCustomPages ? JSON.parse(savedCustomPages) : [];
        customArr.unshift(newPage);
        localStorage.setItem('custom_church_pages', JSON.stringify(customArr));
        showToast('Custom text saved successfully!');
        
        renderPageList(currentData);
        saveOrder();

        const newIndex = currentData.findIndex(p => p.id === newPage.id);
        if (newIndex !== -1) {
            selectPage(newIndex);
        }
        closeModal();
    }
}

addManualTextBtn.addEventListener('click', openModal);
closeModalBtn.addEventListener('click', closeModal);
cancelModalBtn.addEventListener('click', closeModal);
saveCustomTextBtn.addEventListener('click', saveCustomText);

// Paste clipboard content when content edit textarea is clicked (only during new content creation and if empty)
customContentInput.addEventListener('click', async () => {
    if (!editingPageId && !customContentInput.value.trim()) {
        try {
            const text = await navigator.clipboard.readText();
            if (text) {
                customContentInput.value = text;
                showToast('Clipboard content pasted!');
            }
        } catch (err) {
            console.error('Failed to read clipboard: ', err);
        }
    }
});

// Add/Edit Folder Modal UX & Actions
let editingFolderId = null;

const folderModal = document.getElementById('folderModal');
const closeFolderModalBtn = document.getElementById('closeFolderModalBtn');
const cancelFolderModalBtn = document.getElementById('cancelFolderModalBtn');
const saveFolderBtn = document.getElementById('saveFolderBtn');
const folderNameInput = document.getElementById('folderNameInput');

function openFolderEditModal(folderId = null) {
    editingFolderId = folderId;
    const titleEl = document.getElementById('folderModalTitle');
    
    if (folderId) {
        titleEl.textContent = 'Rename Folder';
        const folder = customFolders.find(f => f.id === folderId);
        folderNameInput.value = folder ? folder.title : '';
    } else {
        titleEl.textContent = 'Create Folder';
        folderNameInput.value = '';
    }
    
    folderModal.classList.remove('hidden');
    setTimeout(() => folderNameInput.focus(), 50);
}

function closeFolderModal() {
    folderModal.classList.add('hidden');
    editingFolderId = null;
}

if (closeFolderModalBtn) closeFolderModalBtn.addEventListener('click', closeFolderModal);
if (cancelFolderModalBtn) cancelFolderModalBtn.addEventListener('click', closeFolderModal);
if (folderModal) {
    folderModal.addEventListener('click', (e) => {
        if (e.target === folderModal) closeFolderModal();
    });
}

if (saveFolderBtn) {
    saveFolderBtn.addEventListener('click', () => {
        const folderName = folderNameInput.value.trim();
        if (!folderName) { showToast('Folder name cannot be empty'); return; }
        
        if (editingFolderId) {
            // Edit existing folder name
            const folder = customFolders.find(f => f.id === editingFolderId);
            if (folder) {
                folder.title = folderName;
                localStorage.setItem('church_custom_folders', JSON.stringify(customFolders));
                syncStateToFirebase();
                showToast('Folder renamed successfully!');
            }
        } else {
            // Create new folder
            const newFolder = {
                id: 'folder_' + Date.now(),
                title: folderName,
                isDefault: false
            };
            
            customFolders.push(newFolder);
            localStorage.setItem('church_custom_folders', JSON.stringify(customFolders));
            expandedFolders[newFolder.id] = true;
            localStorage.setItem('church_expanded_folders', JSON.stringify(expandedFolders));
            syncStateToFirebase();
            showToast('Folder created successfully!');
        }
        
        renderPageList(currentData);
        closeFolderModal();
    });
}

const addFolderBtn = document.getElementById('addFolderBtn');
if (addFolderBtn) {
    addFolderBtn.addEventListener('click', () => {
        openFolderEditModal(null);
    });
}

function deleteFolder(folderId) {
    if (!confirm('Are you sure you want to delete this folder? Pages inside will not be deleted.')) return;
    
    // Remove folder
    customFolders = customFolders.filter(f => f.id !== folderId);
    localStorage.setItem('church_custom_folders', JSON.stringify(customFolders));
    
    // Clear folderId from pages that belong to this folder
    currentData.forEach(page => {
        if (page.folderId === folderId) {
            savePageFolder(page.id, null);
        }
    });
    
    delete expandedFolders[folderId];
    localStorage.setItem('church_expanded_folders', JSON.stringify(expandedFolders));
    syncStateToFirebase();
    
    renderPageList(currentData);
    showToast('Folder deleted');
}

editPageBtn.addEventListener('click', () => {
    if (currentPageIndex === -1) return;
    const page = currentData[currentPageIndex];
    editingPageId = page.id;
    customTitleInput.value = page.title.replace(/^Page \d+ - /, '').replace(/Page \d+ - .* \| /, '');
    customContentInput.value = page.slides.join('\n\n');
    
    populateFolderDropdown();
    document.getElementById('customFolder').value = page.folderId || '';

    document.getElementById('addTextModal').querySelector('h3').textContent = 'Edit Page';
    addTextModal.classList.remove('hidden');
    setTimeout(() => {
        customTitleInput.focus();
        customTitleInput.select();
    }, 50);
});

deletePageBtn.addEventListener('click', () => {
    if (currentPageIndex === -1) return;
    if (!confirm('Are you sure you want to delete this page?')) return;
    
    const page = currentData[currentPageIndex];
    if (typeof page.id === 'number') {
        deletedPages.push(page.id);
        localStorage.setItem('church_deleted_pages', JSON.stringify(deletedPages));
    } else {
        let customArr = JSON.parse(localStorage.getItem('custom_church_pages') || '[]');
        customArr = customArr.filter(p => p.id !== page.id);
        localStorage.setItem('custom_church_pages', JSON.stringify(customArr));
    }
    
    syncStateToFirebase();
    currentData.splice(currentPageIndex, 1);
    resetControlPanel();
    renderPageList(currentData);
    showToast('Page deleted');
});

// Close modal on backdrop click
addTextModal.addEventListener('click', (e) => { if (e.target === addTextModal) closeModal(); });

// Back to sidebar button listener for mobile views
const backToSidebarBtn = document.getElementById('backToSidebarBtn');
if (backToSidebarBtn) {
    backToSidebarBtn.addEventListener('click', () => {
        const appContainer = document.querySelector('.app-container');
        if (appContainer) {
            appContainer.classList.remove('view-content');
            appContainer.classList.add('view-sidebar');
        }
    });
}

// ═══════════════════════════════════════════════
//  Nav Tabs & Popups
// ═══════════════════════════════════════════════
const navTabs = document.querySelectorAll('.nav-tab');
const navPopups = document.querySelectorAll('.nav-popup');

navTabs.forEach(tab => {
    tab.addEventListener('click', (e) => {
        e.stopPropagation();
        const targetId = tab.getAttribute('data-popup');
        const popup = document.getElementById(targetId);
        
        // Hide others
        navPopups.forEach(p => {
            if (p.id !== targetId) p.classList.add('hidden');
        });
        navTabs.forEach(t => t.classList.remove('active'));

        // Toggle current
        if (popup) {
            popup.classList.toggle('hidden');
            if (!popup.classList.contains('hidden')) {
                tab.classList.add('active');
            }
        }
    });
});

document.addEventListener('click', (e) => {
    if (!e.target.closest('.nav-tab-wrap')) {
        navPopups.forEach(p => p.classList.add('hidden'));
        navTabs.forEach(t => t.classList.remove('active'));
    }
});

// Popup item selection
document.querySelectorAll('.nav-popup-item').forEach(item => {
    item.addEventListener('click', (e) => {
        e.stopPropagation();
        
        const parentPopup = item.closest('.nav-popup');
        parentPopup.querySelectorAll('.nav-popup-item').forEach(btn => btn.classList.remove('active'));
        item.classList.add('active');

        const settingId = item.getAttribute('data-setting');
        const value = item.getAttribute('data-value');
        if (settingId) {
            const selectEl = document.getElementById(settingId);
            if (selectEl) selectEl.value = value;
            saveSettings(false); // auto-save
        }
        
        navPopups.forEach(p => p.classList.add('hidden'));
        navTabs.forEach(t => t.classList.remove('active'));
    });
});

// Auto-save form inputs on Enter
document.querySelectorAll('.nav-popup-field input[type="text"]').forEach(input => {
    input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
            saveSettings(false);
            navPopups.forEach(p => p.classList.add('hidden'));
            navTabs.forEach(t => t.classList.remove('active'));
        }
    });
});

// Auto-save form inputs as user types
document.querySelectorAll('.nav-popup-field input[type="text"]').forEach(input => {
    input.addEventListener('input', () => {
        saveSettings(true);
    });
});

// Auto-save color pickers on change
document.querySelectorAll('.nav-popup-field input[type="color"]').forEach(input => {
    input.addEventListener('input', () => {
        saveSettings(true);
    });
});

// ═══════════════════════════════════════════════
//  Settings (Inline in Right Panel)
// ═══════════════════════════════════════════════
function applySettingsToNavbar(s) {
    const set = (id, val) => { const el = document.getElementById(id); if (el && val !== undefined) el.value = val; };
    set('motionType',       s.motionType       || 'float-up');
    set('bgGradientStart',  s.bgGradientStart  || '#10172b');
    set('bgGradientEnd',    s.bgGradientEnd    || '#040711');
    set('textColor',        s.textColor        || '#ffffff');
    set('textAnimation',    s.textAnimation    || 'fade');
    set('defSub1',          s.defSub1          || 'தென்னிந்திய திருச்சபை');
    set('defSub2',          s.defSub2          || 'திருநெல்வேலி திருமண்டலம்');
    set('defMain',          s.defMain          || 'தூய யோவான் ஆலயம்');
    set('defLoc',           s.defLoc           || 'சாந்தபுரம்');

    // Sync popup active states
    document.querySelectorAll('.nav-popup-item').forEach(item => {
        const setting = item.getAttribute('data-setting');
        const val = item.getAttribute('data-value');
        if (setting && val && s[setting] === val) {
            const parent = item.closest('.nav-popup');
            if (parent) {
                parent.querySelectorAll('.nav-popup-item').forEach(btn => btn.classList.remove('active'));
                item.classList.add('active');
            }
        }
    });

    if (s.fontSize) {
        currentFontSize = parseFloat(s.fontSize);
        currentFontSizeDisplay.textContent = currentFontSize.toFixed(1) + 'vw';
    }
}

function loadSettings() {
    const saved = localStorage.getItem('church_projector_settings');
    if (!saved) return;
    const s = JSON.parse(saved);
    applySettingsToNavbar(s);
    sendCommand('update_settings', s);
}

function gatherSettings() {
    const get = id => document.getElementById(id)?.value || '';
    return {
        motionType:        get('motionType'),
        bgGradientStart:   get('bgGradientStart'),
        bgGradientEnd:     get('bgGradientEnd'),
        textColor:         get('textColor'),
        textAnimation:     get('textAnimation'),
        defSub1:           get('defSub1'),
        defSub2:           get('defSub2'),
        defMain:           get('defMain'),
        defLoc:            get('defLoc'),
        fontSize:          currentFontSize + 'vw',
    };
}

function saveSettings(silent = false) {
    const settings = gatherSettings();
    localStorage.setItem('church_projector_settings', JSON.stringify(settings));
    db.ref('projectorSettings').set(settings);
    sendCommand('update_settings', settings);
    syncStateToFirebase();
    
    if (!silent) {
        showToast('Settings saved and applied!');
    }
}

saveSettingsBtn.addEventListener('click', () => saveSettings(false));

// ═══════════════════════════════════════════════
//  Online Search Modal
// ═══════════════════════════════════════════════
const searchOnlineModal   = document.getElementById('searchOnlineModal');
const closeSearchOnlineBtn= document.getElementById('closeSearchOnlineBtn');
const onlineSearchInput   = document.getElementById('onlineSearchInput');
const doOnlineSearchBtn   = document.getElementById('doOnlineSearchBtn');
const onlineSearchResults = document.getElementById('onlineSearchResults');

searchOnlineBtn.addEventListener('click', () => {
    onlineSearchInput.value = '';
    onlineSearchResults.innerHTML = '<div style="text-align:center;color:var(--text-muted);padding:20px;">Results will appear here</div>';
    searchOnlineModal.classList.remove('hidden');
});

closeSearchOnlineBtn.addEventListener('click', () => searchOnlineModal.classList.add('hidden'));
searchOnlineModal.addEventListener('click', (e) => { if (e.target === searchOnlineModal) searchOnlineModal.classList.add('hidden'); });

doOnlineSearchBtn.addEventListener('click', async () => {
    const term = onlineSearchInput.value.trim();
    if (!term) return;

    doOnlineSearchBtn.textContent = 'Searching...';
    doOnlineSearchBtn.disabled = true;
    onlineSearchResults.innerHTML = '<div style="text-align:center;color:var(--text-muted);padding:20px;">Searching tamilchristiansongs.in...</div>';

    try {
        const url = `https://tamilchristiansongs.in/?s=${encodeURIComponent(term)}`;
        const proxyUrl = `https://corsproxy.io/?${encodeURIComponent(url)}`;

        const res = await fetch(proxyUrl);
        if (!res.ok) throw new Error(`Proxy returned status ${res.status}`);

        const html = await res.text();
        const parser = new DOMParser();
        const doc = parser.parseFromString(html, 'text/html');

        const links = [];
        const resultElements = doc.querySelectorAll('article, .post, .entry');

        if (resultElements.length > 0) {
            resultElements.forEach(el => {
                const a = el.querySelector('h2 a, .entry-title a, a[rel="bookmark"]');
                if (a && a.href && a.textContent.trim()) {
                    let cleanUrl = a.href;
                    if (cleanUrl.includes('corsproxy.io')) cleanUrl = decodeURIComponent(cleanUrl.split('?')[1]);
                    links.push({ title: a.textContent.trim(), url: cleanUrl });
                }
            });
        }

        if (links.length === 0) {
            doc.querySelectorAll('h2 a, h3 a').forEach(a => {
                if (a.href && !a.href.includes('#') && a.textContent.trim().length > 5) {
                    let cleanUrl = a.href;
                    if (cleanUrl.includes('corsproxy.io')) cleanUrl = decodeURIComponent(cleanUrl.split('?')[1]);
                    links.push({ title: a.textContent.trim(), url: cleanUrl });
                }
            });
        }

        const seen = new Set();
        const uniqueLinks = links.filter(l => {
            if (seen.has(l.url) || l.url.includes('/category/') || l.url.includes('/tag/') || l.url.includes('/author/')) return false;
            seen.add(l.url);
            return true;
        });

        if (uniqueLinks.length === 0) {
            onlineSearchResults.innerHTML = '<div style="text-align:center;color:var(--text-muted);padding:20px;">No results found. Try a different search term.</div>';
        } else {
            onlineSearchResults.innerHTML = '';
            uniqueLinks.forEach(link => {
                const div = document.createElement('div');
                div.className = 'page-item';
                div.style.cssText = 'cursor:pointer;padding:10px;border-bottom:1px solid var(--border);';
                div.textContent = link.title;
                div.onclick = () => fetchOnlineLyrics(link.url, link.title);
                onlineSearchResults.appendChild(div);
            });
        }
    } catch (e) {
        console.error('Search error:', e);
        onlineSearchResults.innerHTML = `<div style="text-align:center;color:var(--danger);padding:20px;">Error: ${e.message}. Please try again later.</div>`;
    }

    doOnlineSearchBtn.textContent = 'Search';
    doOnlineSearchBtn.disabled = false;
});

async function fetchOnlineLyrics(url, title) {
    onlineSearchResults.innerHTML = '<div style="text-align:center;color:var(--text-muted);padding:20px;">Fetching lyrics...</div>';
    try {
        const proxyUrl = `https://corsproxy.io/?${encodeURIComponent(url)}`;
        const res = await fetch(proxyUrl);
        if (!res.ok) throw new Error(`Proxy returned status ${res.status}`);

        const html = await res.text();
        const parser = new DOMParser();
        const doc = parser.parseFromString(html, 'text/html');

        const contentDiv = doc.querySelector('.entry-content, .post-content, article');
        if (!contentDiv) throw new Error("Lyrics content not found on the page.");

        contentDiv.querySelectorAll('script, style, .sharedaddy, .wpcnt, .jp-relatedposts').forEach(el => el.remove());

        let lyrics = [];
        const paragraphs = contentDiv.querySelectorAll('p, h2, h3, div');
        if (paragraphs.length > 0) {
            paragraphs.forEach(p => {
                const text = p.innerText.trim();
                if (text && text.length > 5 && !text.includes('Share this') && !text.includes('Related')) {
                    lyrics.push(text);
                }
            });
        }
        if (lyrics.length === 0) {
            const allText = contentDiv.innerText.trim();
            if (allText) lyrics.push(allText);
        }

        searchOnlineModal.classList.add('hidden');
        openModal();
        document.getElementById('customTitle').value = title;
        document.getElementById('customContent').value = lyrics.join('\n\n');

    } catch (e) {
        console.error('Fetch error:', e);
        onlineSearchResults.innerHTML = `<div style="text-align:center;color:var(--danger);padding:20px;">Error fetching lyrics: ${e.message}</div>`;
    }
}

// ═══════════════════════════════════════════════
//  About View Modal Overlay Toggle
// ═══════════════════════════════════════════════
const navLogoBtn = document.getElementById('navLogoBtn');
const aboutView = document.getElementById('about-view');
const closeAboutBtn = document.getElementById('closeAboutBtn');

if (navLogoBtn && aboutView) {
    navLogoBtn.addEventListener('click', (e) => {
        e.preventDefault();
        aboutView.classList.remove('hidden');
    });
}

if (closeAboutBtn && aboutView) {
    closeAboutBtn.addEventListener('click', (e) => {
        e.preventDefault();
        aboutView.classList.add('hidden');
    });
}

// ═══════════════════════════════════════════════
//  Keyboard Shortcuts
// ═══════════════════════════════════════════════
document.addEventListener('keydown', (e) => {
    // Arrow keys for slide navigation (only when not typing)
    if (document.activeElement.tagName === 'INPUT' || document.activeElement.tagName === 'TEXTAREA') return;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
        e.preventDefault();
        nextSlideBtn.click();
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
        e.preventDefault();
        prevSlideBtn.click();
    } else if (e.key === 'Escape') {
        closeModal();
        searchOnlineModal.classList.add('hidden');
        if (aboutView) aboutView.classList.add('hidden');
    }
});

// ═══════════════════════════════════════════════
//  Admin Authentication & Device Management
// ═══════════════════════════════════════════════

function getDeviceId() {
    let id = localStorage.getItem('cue_device_id');
    if (!id) {
        id = 'dev_' + Math.random().toString(36).substring(2, 15) + '_' + Date.now();
        localStorage.setItem('cue_device_id', id);
    }
    return id;
}

function getDeviceName() {
    const ua = navigator.userAgent;
    let os = "Unknown OS";
    let browser = "Unknown Browser";

    if (ua.indexOf("Win") !== -1) os = "Windows";
    else if (ua.indexOf("Mac") !== -1) os = "macOS";
    else if (ua.indexOf("X11") !== -1) os = "Linux";
    else if (ua.indexOf("Linux") !== -1) os = "Linux";
    else if (ua.indexOf("Android") !== -1) os = "Android";
    else if (ua.indexOf("iPhone") !== -1 || ua.indexOf("iPad") !== -1) os = "iOS";

    if (ua.indexOf("Chrome") !== -1) browser = "Chrome";
    else if (ua.indexOf("Safari") !== -1 && ua.indexOf("Chrome") === -1) browser = "Safari";
    else if (ua.indexOf("Firefox") !== -1) browser = "Firefox";
    else if (ua.indexOf("MSIE") !== -1 || !!document.documentMode) browser = "IE";
    else if (ua.indexOf("Edge") !== -1) browser = "Edge";

    return `${browser} on ${os}`;
}

function isLoggedIn() {
    return localStorage.getItem('cue_admin_logged_in') === 'true';
}

function checkAuth() {
    const loginOverlay = document.getElementById('loginOverlay');
    if (!isLoggedIn()) {
        loginOverlay.classList.remove('hidden');
        setupLoginHandlers();
    } else {
        const deviceId = getDeviceId();
        db.ref(`admin_devices/${deviceId}`).once('value').then(snapshot => {
            if (snapshot.exists()) {
                onAuthSuccess();
            } else {
                localStorage.removeItem('cue_admin_logged_in');
                loginOverlay.classList.remove('hidden');
                setupLoginHandlers();
                showToast('Session expired or revoked.');
            }
        }).catch(err => {
            console.error("Auth verify failed, fallback to local:", err);
            onAuthSuccess();
        });
    }
}

function setupLoginHandlers() {
    const loginForm = document.getElementById('loginForm');
    const loginUsernameInput = document.getElementById('loginUsername');
    const loginPasswordInput = document.getElementById('loginPassword');
    const loginErrorMsg = document.getElementById('loginErrorMsg');
    
    if (!loginForm) return;
    
    loginForm.onsubmit = (e) => {
        e.preventDefault();
        const username = loginUsernameInput.value.trim();
        const password = loginPasswordInput.value.trim();
        
        if (username === 'admin' && password === 'stjohns') {
            loginErrorMsg.classList.add('hidden');
            localStorage.setItem('cue_admin_logged_in', 'true');
            onAuthSuccess();
        } else {
            loginErrorMsg.classList.remove('hidden');
            loginPasswordInput.value = '';
            loginPasswordInput.focus();
        }
    };
}

let authInitialized = false;
function onAuthSuccess() {
    const loginOverlay = document.getElementById('loginOverlay');
    if (loginOverlay) loginOverlay.classList.add('hidden');
    
    const deviceId = getDeviceId();
    const deviceName = getDeviceName();
    
    const deviceRef = db.ref(`admin_devices/${deviceId}`);
    deviceRef.update({
        id: deviceId,
        name: deviceName,
        loginTime: Date.now(),
        lastActive: Date.now(),
        online: true
    }).then(() => {
        deviceRef.child('online').onDisconnect().set(false);
        deviceRef.child('lastActive').onDisconnect().set(Date.now());
    });
    
    if (!window.activeInterval) {
        window.activeInterval = setInterval(() => {
            if (isLoggedIn()) {
                db.ref(`admin_devices/${deviceId}`).update({
                    lastActive: Date.now(),
                    online: true
                });
            }
        }, 20000);
    }
    
    deviceRef.on('value', (snapshot) => {
        if (isLoggedIn() && !snapshot.exists()) {
            logoutCurrentDevice(false);
            showToast('Your session has been revoked from another device.');
        }
    });
    
    db.ref('admin_devices').on('value', (snapshot) => {
        const devices = snapshot.val();
        updateDevicesUI(devices);
    });
    
    if (!authInitialized) {
        authInitialized = true;
        loadStaticData();
        loadSettings();
        setupDevicesDropdownHandlers();
    }
}

function logoutCurrentDevice(notifyDb = true) {
    const deviceId = getDeviceId();
    
    if (notifyDb) {
        db.ref(`admin_devices/${deviceId}`).remove().catch(err => console.error(err));
    }
    
    db.ref(`admin_devices/${deviceId}`).off();
    db.ref('admin_devices').off();
    if (window.activeInterval) {
        clearInterval(window.activeInterval);
        window.activeInterval = null;
    }
    
    localStorage.removeItem('cue_admin_logged_in');
    authInitialized = false;
    
    db.ref('church_app_state').off();
    
    resetControlPanel();
    
    const loginOverlay = document.getElementById('loginOverlay');
    if (loginOverlay) {
        loginOverlay.classList.remove('hidden');
        setupLoginHandlers();
        document.getElementById('loginUsername').value = '';
        document.getElementById('loginPassword').value = '';
        document.getElementById('loginErrorMsg').classList.add('hidden');
    }
}

function logoutDevice(targetDeviceId) {
    if (targetDeviceId === getDeviceId()) {
        logoutCurrentDevice();
    } else {
        db.ref(`admin_devices/${targetDeviceId}`).remove().then(() => {
            showToast('Device logged out successfully.');
        }).catch(err => {
            console.error(err);
            showToast('Failed to log out device.');
        });
    }
}

function logoutOtherDevices() {
    const currentId = getDeviceId();
    db.ref('admin_devices').once('value').then(snapshot => {
        const devices = snapshot.val();
        if (!devices) return;
        
        let count = 0;
        Object.keys(devices).forEach(id => {
            if (id !== currentId) {
                db.ref(`admin_devices/${id}`).remove();
                count++;
            }
        });
        
        if (count > 0) {
            showToast(`Logged out ${count} other device(s).`);
        } else {
            showToast('No other devices to log out.');
        }
    });
}

function updateDevicesUI(devices) {
    const deviceList = document.getElementById('deviceList');
    const deviceCountLabel = document.getElementById('deviceCountLabel');
    const logoutOthersBtn = document.getElementById('logoutOthersBtn');
    const currentId = getDeviceId();
    
    if (!deviceList) return;
    deviceList.innerHTML = '';
    
    if (!devices) {
        deviceCountLabel.textContent = '1 Device';
        return;
    }
    
    const deviceArr = Object.values(devices);
    
    deviceArr.sort((a, b) => {
        if (a.id === currentId) return -1;
        if (b.id === currentId) return 1;
        if (a.online && !b.online) return -1;
        if (!a.online && b.online) return 1;
        return b.lastActive - a.lastActive;
    });
    
    let onlineCount = 0;
    let otherCount = 0;
    
    deviceArr.forEach(dev => {
        if (dev.online) onlineCount++;
        if (dev.id !== currentId) otherCount++;
        
        const isCurrent = dev.id === currentId;
        const item = document.createElement('div');
        item.className = `device-item ${isCurrent ? 'current-device' : ''}`;
        
        const isMobile = /Android|iPhone|iPad|iOS/i.test(dev.name);
        const iconHtml = isMobile 
            ? `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="5" y="2" width="14" height="20" rx="2"></rect><line x1="12" y1="18" x2="12" y2="18.01"></line></svg>`
            : `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="3" width="20" height="14" rx="2"></rect><line x1="8" y1="21" x2="16" y2="21"></line><line x1="12" y1="17" x2="12" y2="21"></line></svg>`;
            
        const statusText = isCurrent 
            ? 'This device' 
            : (dev.online ? 'Active now' : getRelativeTime(dev.lastActive));
            
        item.innerHTML = `
            <div class="device-item-info">
                <div class="device-item-icon">
                    ${iconHtml}
                </div>
                <div class="device-item-details">
                    <span class="device-item-name" title="${dev.name}">${dev.name}</span>
                    <span class="device-item-status">
                        <span class="device-item-status-dot ${dev.online ? 'online' : 'offline'}"></span>
                        ${statusText}
                    </span>
                </div>
            </div>
            ${!isCurrent ? `
                <button class="device-logout-btn" title="Log out this device" onclick="logoutDevice('${dev.id}')">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"></path>
                        <polyline points="16 17 21 12 16 7"></polyline>
                        <line x1="21" y1="12" x2="9" y2="12"></line>
                    </svg>
                </button>
            ` : ''}
        `;
        deviceList.appendChild(item);
    });
    
    deviceCountLabel.textContent = `${onlineCount} Device${onlineCount > 1 ? 's' : ''} Online`;
    
    if (logoutOthersBtn) {
        if (otherCount > 0) {
            logoutOthersBtn.style.display = 'block';
        } else {
            logoutOthersBtn.style.display = 'none';
        }
    }
}

function getRelativeTime(timestamp) {
    if (!timestamp) return 'Offline';
    const diff = Date.now() - timestamp;
    const mins = Math.floor(diff / 60000);
    if (mins < 1) return 'Offline (just now)';
    if (mins < 60) return `Offline ${mins}m ago`;
    const hrs = Math.floor(mins / 60);
    if (hrs < 24) return `Offline ${hrs}h ago`;
    return `Offline`;
}

function setupDevicesDropdownHandlers() {
    const deviceMenuBtn = document.getElementById('deviceMenuBtn');
    const deviceDropdown = document.getElementById('deviceDropdown');
    const logoutOthersBtn = document.getElementById('logoutOthersBtn');
    const logoutSelfBtn = document.getElementById('logoutSelfBtn');
    
    if (!deviceMenuBtn || !deviceDropdown) return;
    
    deviceMenuBtn.onclick = (e) => {
        e.stopPropagation();
        deviceDropdown.classList.toggle('hidden');
        deviceMenuBtn.classList.toggle('active');
    };
    
    if (logoutOthersBtn) {
        logoutOthersBtn.onclick = (e) => {
            e.stopPropagation();
            if (confirm('Are you sure you want to log out all other devices?')) {
                logoutOtherDevices();
                deviceDropdown.classList.add('hidden');
                deviceMenuBtn.classList.remove('active');
            }
        };
    }
    
    if (logoutSelfBtn) {
        logoutSelfBtn.onclick = (e) => {
            e.stopPropagation();
            if (confirm('Are you sure you want to log out?')) {
                logoutCurrentDevice();
            }
        };
    }
    
    document.addEventListener('click', (e) => {
        if (!e.target.closest('#deviceMenuWrap')) {
            deviceDropdown.classList.add('hidden');
            deviceMenuBtn.classList.remove('active');
        }
    });
}

// Expose functions globally for HTML click handlers
window.logoutDevice = logoutDevice;
window.logoutOtherDevices = logoutOtherDevices;
window.logoutCurrentDevice = logoutCurrentDevice;

// ═══════════════════════════════════════════════
//  Init
// ═══════════════════════════════════════════════
window.addEventListener('DOMContentLoaded', () => {
    checkAuth();
});

