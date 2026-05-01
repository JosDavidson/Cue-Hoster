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

const slideTextEl = document.getElementById('slideText');
const defaultOverlayEl = document.getElementById('defaultOverlay');

let clearTimeoutId = null;

// Listen to Firebase database changes
db.ref('projectorCommand').on('value', (snapshot) => {
    const data = snapshot.val();
    if (!data) return; // No data yet

    if (data.action === 'show_slide') {
        showSlide(data.content);
    } else if (data.action === 'clear_slide') {
        clearSlide();
    } else if (data.action === 'change_font_size') {
        slideTextEl.style.fontSize = data.size;
    }
});

function showSlide(content) {
    // Hide default text when presenting
    if (defaultOverlayEl) {
        defaultOverlayEl.classList.add('hidden');
    }

    // Fade out first
    slideTextEl.classList.remove('show');
    
    if (clearTimeoutId) {
        clearTimeout(clearTimeoutId);
    }

    // Wait for transition to complete, then update and fade in
    setTimeout(() => {
        slideTextEl.textContent = content;
        slideTextEl.classList.add('show');
    }, 300); // Must match CSS transition time
}

function clearSlide() {
    slideTextEl.classList.remove('show');
    
    clearTimeoutId = setTimeout(() => {
        slideTextEl.textContent = '';
        // Re-show default text
        if (defaultOverlayEl) {
            defaultOverlayEl.classList.remove('hidden');
        }
    }, 500);
}

// Ensure the page takes full size
window.addEventListener('resize', () => {
    // We could adjust font sizes here based on aspect ratio if needed
});

// Particles background effect
function createParticles() {
    const particlesContainer = document.getElementById('particles');
    for (let i = 0; i < 50; i++) {
        const particle = document.createElement('div');
        particle.style.position = 'absolute';
        particle.style.width = Math.random() * 4 + 1 + 'px';
        particle.style.height = particle.style.width;
        particle.style.background = 'white';
        particle.style.borderRadius = '50%';
        particle.style.opacity = Math.random() * 0.5;
        particle.style.left = Math.random() * 100 + '%';
        particle.style.top = Math.random() * 100 + '%';
        
        // Simple animation logic using custom keyframes or just transform
        const duration = Math.random() * 20 + 10;
        particle.style.animation = `float ${duration}s infinite linear`;
        
        particlesContainer.appendChild(particle);
    }
}

// Add keyframes dynamically
const styleInit = document.createElement('style');
styleInit.innerHTML = `
@keyframes float {
    0% { transform: translateY(0) translateX(0); opacity: 0; }
    10% { opacity: 0.5; }
    90% { opacity: 0.5; }
    100% { transform: translateY(-100vh) translateX(20px); opacity: 0; }
}
`;
document.head.appendChild(styleInit);

createParticles();
