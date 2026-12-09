// TM-025 picture with clickable numbered labels.
// Coordinates are in the original picture's pixels (408 x 515); the HD file is exactly 4x, so they still line up.
window.MouseArt = (function () {
  const W = 408, H = 515;
  const buttons = [
    {id: 'L',  n: '1', label: 'Left button',        box: [7, 60],   dot: [170, 70]},
    {id: 'R',  n: '2', label: 'Right button',       box: [384, 80], dot: [290, 89]},
    {id: 'M',  n: '3', label: 'Wheel click',        box: [7, 103],  dot: [212, 113]},
    {id: 'T1', n: '4', label: 'Top button (front)', box: [384, 152], dot: [228, 160]},
    {id: 'T2', n: '5', label: 'Top button (rear)',  box: [384, 202], dot: [228, 212]},
    {id: 'S1', n: '6', label: 'Side button (front)', box: [7, 177], dot: [118, 186]},
    {id: 'S2', n: '7', label: 'Side button (rear)',  box: [3, 256], dot: [121, 265]},
    {id: 'W1', n: '8', label: 'Thumb wheel up',     box: [4, 211],  dot: [121, 220]},
    {id: 'W2', n: '9', label: 'Thumb wheel down',   box: [27, 211], dot: [121, 224]},
  ];
  const pct = (v, t) => (v / t * 100).toFixed(3) + '%';
  function html(opts) {
    opts = opts || {};
    let hot = '';
    if (opts.hotspots) {
      hot = buttons.map(b => `
        <span class="mdot" data-dot="${b.id}" style="left:${pct(b.dot[0], W)};top:${pct(b.dot[1], H)}"></span>
        <button class="mhot" data-b="${b.id}" title="${b.label}"
          style="left:${pct(b.box[0] - 3, W)};top:${pct(b.box[1] - 3, H)};width:${pct(26, W)};height:${pct(24, H)}"></button>`).join('');
    }
    return `<div class="mpic ${opts.cls || ''}"><img src="assets/${opts.clean ? 'mouse_clean.png' : 'mouse.png'}" alt="TM-025" draggable="false">${hot}</div>`;
  }
  return {html, buttons, W, H};
})();
