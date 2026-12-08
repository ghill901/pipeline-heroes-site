const strip = document.querySelector(".work-logos");
const control = document.querySelector(".logo-toggle");
const track = strip.querySelector(".logo-track");
const logos = track.querySelector(".logo-group");
const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
const repeat = logos.cloneNode(true);
repeat.setAttribute("aria-hidden", "true");

function updateMotion() {
  if (motion.matches) {
    repeat.remove();
  } else {
    track.append(repeat);
  }
  strip.toggleAttribute("data-moving", !motion.matches);
  control.hidden = motion.matches;
}

control.addEventListener("click", () => {
  const paused = strip.toggleAttribute("data-paused");
  control.toggleAttribute("data-paused", paused);
  control.textContent = paused ? "Play logos" : "Pause logos";
});

motion.addEventListener("change", updateMotion);
updateMotion();
