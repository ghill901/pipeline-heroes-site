const strip = document.querySelector(".work-logos");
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
  strip.tabIndex = motion.matches ? -1 : 0;
}

motion.addEventListener("change", updateMotion);
updateMotion();
