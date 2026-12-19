export async function readFile(file) {
  if (file.size > 25 * 1024 ** 2) throw Error("Максимальный размер файла — 25 МБ.");
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (/\.txt$/i.test(file.name)) {
    try { return new TextDecoder("utf8", {fatal:true}).decode(bytes); }
    catch { return new TextDecoder("windows-1251").decode(bytes); }
  }
  if (/\.docx$/i.test(file.name)) {
    const {unzipSync} = await import("./browser.js");
    const path = "word/document.xml";
    const xml = unzipSync(bytes, {filter: entry => entry.name === path && entry.originalSize < 32 * 1024 ** 2})[path];
    if (!xml) throw Error("Не найден текст Word. Проверьте формат и размер документа.");
    const doc = new DOMParser().parseFromString(new TextDecoder().decode(xml), "application/xml");
    const tags = name => Array.from(doc.getElementsByTagNameNS("*", name));
    for (const tag of ["br","cr","tab"]) for (const node of tags(tag)) node.replaceWith(tag === "tab" ? " " : "\n");
    return tags("p").map(p => p.textContent.trim()).join("\n");
  }
  if (!/\.pdf$/i.test(file.name)) throw Error("Выберите DOCX, TXT или PDF.");
  const pdf = await import("./pdf.min.mjs");
  pdf.GlobalWorkerOptions.workerSrc = new URL("./pdf.worker.min.mjs", import.meta.url).href;
  const task = pdf.getDocument({data: bytes, isEvalSupported:false});
  try {
    const doc = await task.promise;
    let text = "";
    for (let i=1; i<=doc.numPages; i++) {
      const page = await doc.getPage(i);
      const content = await page.getTextContent();
      let y;
      for (const item of content.items) {
        if (!item.str) continue;
        const top = item.transform[5];
        if (Math.abs(top-y) > Math.max(3,item.height*.6)) text += "\n";
        text += item.str + (item.hasEOL ? "\n" : "");
        y = top;
      }
      text += "\n";
      page.cleanup();
    }
    if (!text.trim()) throw Error("В PDF нет текста. Сначала распознайте скан и загрузите текстовый PDF.");
    return text;
  } finally { await task.destroy(); }
}

export function parseQuestions(text) {
  const questions = [];
  let q;
  for (let line of text.split(/\r\n?|\n/).map(s => s.trim()).filter(Boolean)) {
    const header = line.match(/^(?:вопрос\s*)?№?\s*\d{1,5}\s*(?:\.(?!\d)|[):])\s*(.+)$/i);
    if (header || !q) {
      if (!header && !q && /^(?:вопрос\s*)?№?\s*\d+[.):]/im.test(text)) continue;
      q = {prompt:header ? header[1] : line, options:[], correctIndices:[]};
      questions.push(q);
      continue;
    }
    const option = line.match(/^([*+]?)[ \t]*(?:[а-яёa-z][.)]|[-•])\s*(.*)$/i);
    if (option) line = option[1] + option[2];
    if (/^[*+]|[*]$/.test(line)) q.correctIndices.push(q.options.length);
    q.options.push(line.replace(/^[*+]\s*|\s*[*]$/g,"").trim());
  }
  return questions;
}
