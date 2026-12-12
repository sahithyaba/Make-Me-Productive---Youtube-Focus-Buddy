document.addEventListener('DOMContentLoaded', function () {
  const loaderContainer = document.getElementById('loaderContainer');
  const loaderMessage = loaderContainer.querySelector('.loader-message');
  
  // Array of inspirational messages
  const messages = [
    "Loading your productivity insights...",
    "Preparing to boost your focus...",
    "Getting your learning stats ready...",
    "Making YouTube work better for you...",
    "Calculating your educational progress..."
  ];
  
  // Show random message
  loaderMessage.textContent = messages[Math.floor(Math.random() * messages.length)];

  const toggle = document.getElementById('toggleFilter');
  const filteredCount = document.getElementById('filteredCount');
  const educationalCount = document.getElementById('educationalCount');
  const productivityScore = document.getElementById('productivityScore');
  const totalVideos = document.getElementById('totalVideos');
  const educationalTime = document.getElementById('educationalTime');
  const educationalProgress = document.getElementById('educationalProgress');
  const educationalPercentage = document.getElementById('educationalPercentage');

  // Set a timeout to ensure loader shows for at least 500ms
  const minimumLoaderTime = new Promise(resolve => setTimeout(resolve, 500));

  function renderStats(stats = {}) {
    filteredCount.textContent = stats.filteredCount ?? 0;
    educationalCount.textContent = stats.educationalCount ?? 0;
    totalVideos.textContent = stats.totalVideos ?? 0;
    educationalTime.textContent = `${Math.round((stats.watchTime?.educational ?? 0) / 60)} min`;
    educationalProgress.style.width = `${stats.educationalPercentage ?? 0}%`;
    educationalPercentage.textContent = `${stats.educationalPercentage ?? 0}%`;
    productivityScore.textContent = `${stats.productivityScore ?? 0}%`;
  }

  let liveStatsReceived = false;
  let liveStats;
  let ready = false;
  toggle.disabled = true;
  chrome.storage.onChanged.addListener((changes, namespace) => {
    if (namespace === 'local' && changes.videoStats) {
      liveStatsReceived = true;
      liveStats = changes.videoStats.newValue;
      if (ready && toggle.checked) renderStats(liveStats);
    }
  });

  let initialHideTimer;

  // Load the current setting and stats
  Promise.all([
    new Promise(resolve => chrome.storage.sync.get(['distractionFilterEnabled'], resolve)),
    new Promise(resolve => chrome.storage.local.get(['videoStats'], resolve)),
    minimumLoaderTime
  ]).then(([settingsResult, statsResult]) => {
    // Update toggle state
    toggle.checked = !!settingsResult.distractionFilterEnabled;
    
    ready = true;
    toggle.disabled = false;
    renderStats(toggle.checked ? (liveStatsReceived ? liveStats : statsResult.videoStats) : undefined);

    // Hide loader
    loaderContainer.style.opacity = '0';
    initialHideTimer = setTimeout(() => {
      loaderContainer.style.display = 'none';
    }, 200);
  }).catch(error => {
    toggle.disabled = false;
    console.error('Error loading stats:', error);
    // Hide loader even if there's an error
    loaderContainer.style.display = 'none';
  });
  // Listen for changes to the toggle switch
  toggle.addEventListener("change", () => {
    clearTimeout(initialHideTimer);
    // Show loader when toggle changes
    toggle.disabled = true;
    loaderContainer.style.display = 'flex';
    loaderContainer.style.opacity = '1';
    loaderMessage.textContent = toggle.checked ? 
      "Enabling focus mode..." : 
      "Disabling focus mode...";

    const finishToggle = () => {
      loaderContainer.style.display = 'none';
      toggle.disabled = false;
    };

    // Save the new setting
    chrome.storage.sync.set({ 
      distractionFilterEnabled: toggle.checked,
      lastUpdated: Date.now()
    }, () => {
      if (chrome.runtime.lastError) {
        toggle.checked = !toggle.checked;
        console.error('Error saving focus mode:', chrome.runtime.lastError);
        finishToggle();
        return;
      }
      // If enabling the filter, reload all YouTube tabs
      if (toggle.checked) {
        chrome.tabs.query({ url: "*://*.youtube.com/*" }, (tabs) => {
          if (tabs.length > 0) {
            tabs.forEach(tab => {
              chrome.tabs.reload(tab.id);
            });
          }
          // Hide loader after a short delay
          if (tabs.length) setTimeout(finishToggle, 500);
          else finishToggle();
        });
      } else {
        // Clear the popup immediately, even if no YouTube tab is open.
        renderStats();
        chrome.tabs.query({ url: "*://*.youtube.com/*" }, (tabs) => {
          const messagePromises = tabs.map(tab => new Promise(resolve => {
            chrome.tabs.sendMessage(tab.id, { type: 'toggleFilter', enabled: false }, () => {
              if (chrome.runtime.lastError) {
                console.log('Tab communication error:', chrome.runtime.lastError);
              }
              resolve();
            });
          }));
          Promise.all(messagePromises).then(finishToggle);
        });
      }
    });
  });
});
