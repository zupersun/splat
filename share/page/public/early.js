// Starts loading the object while the viewer itself still loads. Safari loads a file
// twice when it is announced with <link rel="preload"> instead.
window.earlyObject = fetch(document.currentScript.dataset.object);
window.earlyObject.catch(() => {}); // shared.tsx reports it.
