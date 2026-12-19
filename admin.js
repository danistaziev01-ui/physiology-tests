import {readFile, parseQuestions} from "./imports.js";
const $ = id => document.getElementById(id);
const key = "stomat-editor-v1";
const blank = () => ({prompt:"", options:["",""], correctIndices:[]});
const fresh = () => ({title:"", questions:[blank()], index:0});
let draft = fresh(), revision = 0;
try { draft = JSON.parse(localStorage.getItem(key)) || fresh(); } catch {}
const current = () => draft.questions[draft.index];
const empty = q => !q.prompt.trim() && !q.options.some(s => s.trim());
function save() {
  revision++;
  $("publish").hidden = true;
  $("message").textContent = $("status").textContent = "";
  try {
    localStorage.setItem(key, JSON.stringify(draft));
    $("saved").textContent = "Черновик сохранён в этом браузере.";
  } catch { $("saved").textContent = "Не удалось сохранить черновик. Не закрывайте страницу."; }
}
function render() {
  const q = current();
  $("name").value = draft.title;
  $("prompt").value = q.prompt;
  $("jump").replaceChildren(...draft.questions.map((_,i) => new Option("Вопрос "+(i+1)+" из "+draft.questions.length,i)));
  $("jump").value = draft.index;
  $("prev").disabled = !draft.index;
  $("next").disabled = draft.index === draft.questions.length-1;
  $("option").disabled = q.options.length >= 28;
  $("options").replaceChildren();
  q.options.forEach((value,i) => {
    const row = document.createElement("div");
    row.className = "choice";
    const mark = document.createElement("input");
    mark.type = "checkbox";
    mark.checked = q.correctIndices.includes(i);
    mark.setAttribute("aria-label","Верный ответ "+(i+1));
    mark.onchange = () => {
      q.correctIndices = q.options.flatMap((_,j) => (j===i ? mark.checked : q.correctIndices.includes(j)) ? [j] : []);
      save();
    };
    const field = document.createElement("textarea");
    field.rows = 2;
    field.placeholder = "Вариант "+(i+1);
    field.setAttribute("aria-label",field.placeholder);
    field.value = value;
    field.oninput = () => { q.options[i] = field.value; save(); };
    const remove = document.createElement("button");
    remove.className = "close";
    remove.textContent = "×";
    remove.setAttribute("aria-label","Удалить вариант "+(i+1));
    remove.onclick = () => {
      q.options.splice(i,1);
      q.correctIndices = q.correctIndices.filter(j=>j!==i).map(j=>j>i ? j-1 : j);
      save(); render();
    };
    row.append(mark, field, remove);
    $("options").append(row);
  });
}
function go(i) {
  draft.index = i;
  save(); render();
  $("prompt").focus();
}
$("jump").onchange = () => go(Number($("jump").value));
$("prev").onclick = () => go(draft.index-1);
$("next").onclick = () => go(draft.index+1);
$("name").oninput = () => { draft.title = $("name").value; save(); };
$("prompt").oninput = () => { current().prompt = $("prompt").value; save(); };
$("option").onclick = () => { current().options.push(""); save(); render(); $("options").lastChild.children[1].focus(); };
$("add").onclick = () => { draft.questions.push(blank()); go(draft.questions.length-1); };
$("remove").onclick = () => {
  if (!empty(current()) && !confirm("Удалить текущий вопрос?")) return;
  draft.questions.splice(draft.index,1);
  if (!draft.questions.length) draft.questions.push(blank());
  go(Math.min(draft.index,draft.questions.length-1));
};
$("clear").onclick = () => {
  if (!confirm("Очистить черновик и начать новый тест? Опубликованные тесты сохранятся.")) return;
  draft = fresh(); $("cancel").click(); $("notice").textContent = ""; save(); render(); $("name").focus();
};
$("paste").onclick = () => { $("importer").hidden = false; $("raw").focus(); };
$("cancel").onclick = () => { $("importer").hidden = true; $("raw").value = ""; };
$("file").onchange = async event => {
  const file = event.target.files[0];
  if (!file) return;
  event.target.value = "";
  $("notice").textContent = "Читаю документ…";
  $("file").disabled = true;
  try {
    const text = await readFile(file);
    if (!text.trim()) throw Error("Нет текста для разбора.");
    $("raw").value = text;
    $("paste").click();
    $("notice").textContent = "Проверьте переносы строк, уберите заголовки и номера страниц. Затем добавьте вопросы.";
  } catch (e) { $("notice").textContent = "Не удалось прочитать файл. "+e.message; }
  finally { $("file").disabled = false; }
};
$("parse").onclick = () => {
  const list = parseQuestions($("raw").value);
  if (!list.length) return $("raw").focus();
  if (list.some(q=>q.options.length>28)) {
    $("notice").textContent = "Больше 28 вариантов у вопроса. Проверьте нумерацию и переносы строк.";
    $("format").open = true;
    return;
  }
  if (empty(draft.questions.at(-1))) draft.questions.pop();
  const start = draft.questions.length;
  draft.questions.push(...list);
  $("cancel").click();
  go(start);
  $("notice").textContent = "Добавлено вопросов — "+list.length+". Проверьте текст и отмеченные ответы.";
};
function validate() {
  if (!draft.title.trim()) {
    $("status").textContent = "Введите название теста.";
    $("name").focus();
    return false;
  }
  for (const [i,q] of draft.questions.entries()) {
    const options = q.options.map(s=>s.trim());
    const error = !q.prompt.trim() ? "Введите вопрос." :
      options.length<2 || options.includes("") ? "Заполните минимум два варианта и удалите пустые." :
      new Set(options).size!==options.length ? "Уберите одинаковые варианты." :
      !q.correctIndices.length ? "Отметьте верные ответы." : "";
    if (error) {
      go(i);
      $("status").textContent = "Вопрос "+(i+1)+". "+error;
      $("notice").textContent = $("status").textContent;
      return false;
    }
  }
  $("notice").textContent = "";
  $("status").textContent = "Все вопросы заполнены. Всего — "+draft.questions.length+". Сверьте ключи перед публикацией.";
  return true;
}
$("check").onclick = validate;
$("export").onclick = async () => {
  if (!validate()) return;
  const version = revision;
  $("export").disabled = true;
  $("message").textContent = "Проверяю каталог…";
  try {
    const response = await fetch("./tests.json",{cache:"no-store"});
    if (!response.ok) throw Error();
    const tests = await response.json();
    if (version!==revision) return;
    if (tests.some(t=>t.title.trim().toLowerCase()===draft.title.trim().toLowerCase())) {
      $("message").textContent = "Такой тест уже опубликован. Для нового теста выберите другое название.";
      return;
    }
    tests.push({id:"custom-"+crypto.randomUUID(),title:draft.title.trim(),questions:draft.questions});
    URL.revokeObjectURL($("download").href);
    $("download").href = URL.createObjectURL(new Blob([JSON.stringify(tests,null,2)],{type:"application/json"}));
    $("publish").hidden = false;
    $("message").textContent = "Каталог готов. В него включены все ранее добавленные тесты.";
    $("publish").scrollIntoView({block:"nearest"});
  } catch { $("message").textContent = "Не удалось получить каталог. Проверьте подключение и повторите."; }
  finally { $("export").disabled = false; }
};
render();
