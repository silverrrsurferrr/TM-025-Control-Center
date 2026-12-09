/* TM-025 Control Center - updates card and banner (the service does the work) */
(() => {
  let dismissed = null, timer = null, last = null;
  async function poll() {
    clearTimeout(timer);
    let u = null;
    try { u = await api.update_state(); } catch (e) { /* window closing */ }
    if (u) draw(u);
    const busy = u && /checking|downloading|installing/.test(u.status);
    const onSet = $('#page-set') && $('#page-set').classList.contains('active');
    timer = setTimeout(poll, busy ? 400 : onSet ? 2000 : 30000);
  }
  function draw(u) {
    last = u;
    const busy = u.status === 'downloading' || u.status === 'installing';
    $('#upver').textContent = 'v' + u.current;
    $('#upmsg').textContent = {
      idle: 'Checks GitHub for new versions.', checking: 'Checking…', uptodate: 'You have the latest version.',
      available: u.can_install ? `Version ${u.latest} is available.` : `Version ${u.latest} is available on GitHub.`,
      downloading: `Downloading version ${u.latest}… ${Math.round(u.progress * 100)}%`,
      installing: 'Installing… the app restarts in a moment.', error: u.error || 'Something went wrong.'}[u.status] || '';
    $('#upmsg').classList.toggle('err', u.status === 'error');
    $('#upgo').hidden = busy || !(u.status === 'available' || (u.status === 'error' && u.latest && u.latest !== u.current));
    $('#upgo').textContent = u.can_install ? 'Update now' : 'Download';
    $('#upcheck').disabled = busy || u.status === 'checking';
    $('#upprog').hidden = !busy;
    $('#upprog i').style.width = (busy ? Math.max(4, u.progress * 100) : 0) + '%';
    const b = $('#upbanner');
    if (u.status === 'available' && u.can_install && dismissed !== u.latest) {
      if (!b.querySelector('#bup')) {
        b.innerHTML = `⬆ <span>Version <b>${u.latest}</b> is available.</span><button class="btn sm primary" id="bup">Update now</button><button class="btn sm ghost" id="bupx">Later</button>`;
        $('#bup').onclick = install;
        $('#bupx').onclick = () => { dismissed = u.latest; b.classList.remove('show'); };
      }
      b.classList.add('show');
    } else b.classList.remove('show');
  }
  async function install() {
    if (last && !last.can_install) { api.open_release(); return; }
    if (await api.install_update()) { toast(`Updating to ${last.latest}…`, 'info', 4000); poll(); }
  }
  function start() {
    $('#upcheck').onclick = async () => { await api.check_update(); setTimeout(poll, 150); };
    $('#upgo').onclick = install;
    $('#uprel').onclick = () => api.open_release();
    $$('#nav button').forEach(b => b.addEventListener('click', () => setTimeout(poll, 50)));
    poll();
  }
  window.addEventListener('pywebviewready', () => setTimeout(start, 300));
})();
