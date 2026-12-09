(() => {
  const message = document.getElementById("messageText");
  const counter = document.getElementById("message-character-count");
  const announcement = document.getElementById("message-counter-announcement");

  if (!message || !counter || !announcement) return;

  const limit = Number(message.maxLength) || 5000;
  let lastAnnouncedBand = Math.floor(message.value.length / 1000);

  const updateCounter = () => {
    const length = message.value.length;
    const band = Math.floor(length / 1000);
    counter.textContent = `${length.toLocaleString()} / ${limit.toLocaleString()}`;

    if (band < lastAnnouncedBand) {
      lastAnnouncedBand = band;
    } else if (band > lastAnnouncedBand && length > 0) {
      lastAnnouncedBand = band;
      if (length >= limit) {
        announcement.textContent = `Message limit reached at ${limit.toLocaleString()} characters.`;
      } else {
        announcement.textContent = `${length.toLocaleString()} characters used. ${(limit - length).toLocaleString()} characters remaining.`;
      }
    }
  };

  message.addEventListener("input", updateCounter);
  updateCounter();
})();
