// テスト用の draw.io のビューアーの代わり（本物と同じ GraphViewer.createViewerForElement を持つ）。
// 読み込まれた回数と、描いたページ・設定を、組み込み先のページの window.__drawio に残す。
// 描く図は、ページの名前を書いた SVG（本物と同じく min-width・min-height で大きさを決め、viewBox はない）。
// サニタイズで消えるはずのイベント属性を含む。中身に「broken」とあるファイルは描けずにエラーにする。
(() => {
  const log = (window.parent.__drawio ??= { loads: 0, draws: [] });
  log.loads += 1;
  const SVG = 'http://www.w3.org/2000/svg';
  window.GraphViewer = {
    createViewerForElement(element, done) {
      const config = JSON.parse(element.getAttribute('data-mxgraph'));
      log.draws.push({ page: config.page, dark: config['dark-mode'], autoFit: config['auto-fit'] });
      if (config.xml.includes('broken')) throw new Error('Not a diagram file');
      const doc = new DOMParser().parseFromString(config.xml, 'text/xml');
      const diagrams = doc.getElementsByTagName('diagram');
      const name = diagrams.length > 0 ? diagrams[config.page].getAttribute('name') || `page ${config.page}` : 'single';
      const svg = document.createElementNS(SVG, 'svg');
      svg.setAttribute('style', 'left: 0px; top: 0px; width: 100%; height: 100%; display: block; min-width: 640px; min-height: 320px;');
      const text = document.createElementNS(SVG, 'text');
      text.setAttribute('class', 'page-name');
      text.setAttribute('x', '10');
      text.setAttribute('y', '30');
      text.setAttribute('onmouseover', 'parent.__ran = true');
      text.textContent = name;
      const label = document.createElementNS(SVG, 'foreignObject');
      label.setAttribute('x', '10');
      label.setAttribute('y', '40');
      label.setAttribute('width', '200');
      label.setAttribute('height', '40');
      const div = document.createElementNS('http://www.w3.org/1999/xhtml', 'div');
      div.setAttribute('class', 'label');
      div.textContent = name;
      label.append(div);
      svg.append(text, label);
      element.append(svg);
      setTimeout(done, 0);
    },
  };
})();
