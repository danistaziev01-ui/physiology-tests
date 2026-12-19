"use strict";

const storageKey = "physiology-journal-results-v1";
const draftKeyPrefix = "physiology-journal-draft-v1:";
const studyHistoryKey = "physiology-dentistry-answers-v1";
const memoryDrafts = new Map();
const catalog = document.querySelector("#chapters");
const dentalCatalog = document.querySelector("#dental-chapters");
const quiz = document.querySelector("#quiz");
const quizTitle = document.querySelector("#quiz-title");
const quizBody = document.querySelector("#quiz-body");
const closeQuiz = document.querySelector("#quiz-close");
const letters = [..."АБВГДЕЖЗИКЛМНОПРСТУФХЦЧШЩЭЮЯ"];
const extra = [];
const extraList = document.querySelector("#extra-list");
const dentalTest = {
  id: "dentistry-semester-3",
  title: "Все вопросы по стоматологии",
  questions: dentalTopics.flatMap(({ questions }) => questions),
};
const studySections = new Map();
const refreshStudySetups = [];
const studyQuestionIndices = new Map(
  [...dentalTest.questions, ...topics.flatMap(({ questions }) => questions)].map((question, index) => [question, index]),
);
const allTopics = [...topics, dentalTest];
const digestion = topics.find(({ id }) => id === "digestion");
const maxillofacial = topics.find(({ id }) => id === "maxillofacial");
const mixedTest = {
  id: "digestion-maxillofacial",
  title: "Пищеварение и ЧЛО",
  questions: Array.from(
    { length: Math.max(digestion.questions.length, maxillofacial.questions.length) },
    (_, index) => [digestion.questions[index], maxillofacial.questions[index]],
  ).flat().filter(Boolean),
};
const results = loadResults();
const studyHistory = readStudyHistory();
let attempt;
let quizOpener;

function loadResults() {
  const loaded = new Map();
  try {
    const stored = JSON.parse(localStorage.getItem(storageKey));
    // Keep saved scores from the earlier, separate dentistry tests.
    for (const { id, questions } of [...allTopics, mixedTest, ...dentalTopics]) {
      const saved = stored?.[id];
      // The first version stored the score as a number and every quiz had three questions.
      const result = Number.isInteger(saved) ? { score: saved, total: 3 } : saved;
      if (Number.isInteger(result?.score) && Number.isInteger(result.total) &&
          result.score >= 0 && result.score <= result.total &&
          result.total > 0 && result.total <= questions.length) {
        loaded.set(id, result);
      }
    }
  } catch {
    // Browser storage may be blocked or contain invalid JSON.
  }
  return loaded;
}

function loadDraft(topic) {
  try {
    const saved = memoryDrafts.has(topic.id)
      ? memoryDrafts.get(topic.id)
      : JSON.parse(localStorage.getItem(draftKeyPrefix + topic.id));
    if (saved?.bankSize !== topic.questions.length) return;

    const { index, questionIndices, responses } = saved;
    // Older drafts only stored a custom order for mistake reviews.
    const isReview = saved.isReview ?? (questionIndices !== null);
    if (typeof isReview !== "boolean" || (isReview && questionIndices === null)) return;
    let questions = topic.questions;
    if (questionIndices !== null) {
      if (!Array.isArray(questionIndices) || !questionIndices.length ||
          (!isReview && !topic.isStudy && questionIndices.length !== questions.length) ||
          new Set(questionIndices).size !== questionIndices.length ||
          !questionIndices.every((position) => Number.isInteger(position) && position >= 0 &&
            position < questions.length)) return;
      questions = questionIndices.map((position) => questions[position]);
    }
    if (!Array.isArray(responses) || responses.length > questions.length ||
        !Number.isInteger(index) || index < 0 || index >= responses.length) return;

    const answers = [];
    for (const [i, response] of responses.entries()) {
      const question = questions[i];
      const selected = response?.selected;
      if (!Array.isArray(selected) || typeof response.submitted !== "boolean" ||
          !selected.every((option) => Number.isInteger(option) && option >= 0 && option < question.options.length) ||
          new Set(selected).size !== selected.length ||
          (question.correctIndices.length === 1 && selected.length > 1) ||
          (response.submitted && selected.length === 0) ||
          (!response.submitted && i < responses.length - 1)) return;
      answers.push(response.submitted ? gradeAnswer(question, selected) : { selectedIndices: selected });
    }
    return { topic, questions, isReview, index, answers, completed: false };
  } catch {
    // Unavailable or invalid storage does not prevent a new attempt.
  }
}

function storeDraft(topic, draft) {
  const key = draftKeyPrefix + topic.id;
  try {
    if (draft) {
      localStorage.setItem(key, JSON.stringify(draft));
    } else {
      localStorage.removeItem(key);
    }
    memoryDrafts.delete(topic.id);
  } catch {
    memoryDrafts.set(topic.id, draft);
  }
}

function saveDraft() {
  const { topic, questions, isReview, index, answers, completed } = attempt;
  if (completed) return;
  if (questions === topic.questions && answers.length === 1 && !answers[0].selectedIndices.length) return;
  storeDraft(topic, {
    bankSize: topic.questions.length,
    index,
    isReview,
    questionIndices: questions === topic.questions ? null : questions.map((question) => topic.questions.indexOf(question)),
    responses: answers.map(({ selectedIndices, passed }) => ({
      selected: selectedIndices,
      submitted: passed !== undefined,
    })),
  });
}

function element(tag, className, content) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (content !== undefined) node.textContent = content;
  return node;
}

function button(label, className) {
  const node = element("button", className, label);
  node.type = "button";
  return node;
}

function quantity(count, forms) {
  const last = count % 10;
  const teens = count % 100 >= 11 && count % 100 <= 14;
  return count + " " + forms[!teens && last === 1 ? 0 : !teens && last >= 2 && last <= 4 ? 1 : 2];
}

function renderCatalog(container, entries) {
  container.replaceChildren();

  for (const topic of entries) {
    const article = element("article", "chapter");
    const heading = element("h3", "", topic.title);
    const action = button("", "topic");
    const draft = loadDraft(topic);
    const actionText = draft ? "Продолжить тест" : "Открыть тест";
    action.setAttribute("aria-label", actionText + " «" + topic.title + "»");
    action.dataset.topic = topic.id;
    const questionCount = quantity(topic.questions.length, ["вопрос", "вопроса", "вопросов"]);
    const tail = element("span", "topic-tail", questionCount + draftText(draft) + scoreText(topic));
    const arrow = element("span", "topic-arrow", "↗");
    arrow.setAttribute("aria-hidden", "true");
    tail.append(arrow);
    action.addEventListener("click", () => openQuiz(topic, action));
    article.append(heading, tail, action);
    const study = studySections.get(topic.id);
    if (study) {
      const section = element("div");
      section.append(article, study);
      container.append(section);
    } else {
      container.append(article);
    }
  }
}

function draftText(draft) {
  if (!draft) return "";
  const label = draft.isReview ? "Повторение" : "Продолжить";
  return " · " + label + " с вопроса " + (draft.index + 1) + " из " + draft.questions.length;
}

function scoreText(topic) {
  const result = results.get(topic.id);
  if (!result) return "";
  const label = result.total === topic.questions.length ? "Лучший результат" : "Ранее";
  return " · " + label + " " + result.score + " из " + result.total;
}

function renderProgress() {
  const completedTopics = allTopics.filter(({ id }) => results.has(id)).length;
  document.querySelector("#progress-count").textContent = completedTopics + " из " + allTopics.length + " тем";
  document.querySelector("#progress-summary").textContent = results.size
    ? "Лучшие результаты сохраняются в этом браузере."
    : "Завершите первый тест, чтобы увидеть результат.";
  const progress = document.querySelector("#progress-bar");
  progress.max = allTopics.length;
  progress.value = completedTopics;
  const draft = loadDraft(mixedTest);
  document.querySelector("#mixed-summary").textContent =
    quantity(mixedTest.questions.length, ["вопрос", "вопроса", "вопросов"]) + draftText(draft) + scoreText(mixedTest);
  document.querySelector("#start-mixed").textContent = draft ? "Продолжить общий тест" : "Пройти обе темы";
}

function openQuiz(topic, opener) {
  const draft = loadDraft(topic);
  if (draft) {
    showQuiz(draft, opener);
  } else {
    startQuiz(topic, opener);
  }
}

function startQuiz(topic, opener = quizOpener, { questions = topic.questions, isReview = false } = {}) {
  showQuiz({ topic, questions, isReview, index: 0, answers: [], completed: false }, opener);
}

function showQuiz(nextAttempt, opener) {
  quizOpener = opener;
  attempt = nextAttempt;
  quizTitle.textContent = attempt.topic.title;
  if (!quiz.open) quiz.showModal();
  renderQuestion();
}

function gradeAnswer({ prompt, options, correctIndices }, selectedIndices) {
  const optionText = (optionIndex) => letters[optionIndex] + ". " + options[optionIndex];
  return {
    selectedIndices,
    prompt,
    correct: correctIndices.map(optionText).join(" / "),
    selected: selectedIndices.map(optionText).join(" / "),
    passed: selectedIndices.length === correctIndices.length &&
      selectedIndices.every((optionIndex) => correctIndices.includes(optionIndex)),
  };
}

function readStudyHistory() {
  const history = {};
  try {
    const saved = JSON.parse(localStorage.getItem(studyHistoryKey));
    for (const index of studyQuestionIndices.values()) {
      if (typeof saved?.[index] === "boolean") history[index] = saved[index];
    }
  } catch {
    // Keep the answers in memory if browser storage is unavailable.
  }
  return history;
}

function saveStudyHistory() {
  try {
    localStorage.setItem(studyHistoryKey, JSON.stringify(studyHistory));
  } catch {
    // Keep the answers in memory if browser storage is unavailable.
  }
}

function importDraftAnswers() {
  let changed = false;
  for (const topic of [dentalTest, ...dentalTopics, ...topics, mixedTest]) {
    const draft = loadDraft(topic);
    if (!draft) continue;
    for (const [index, response] of draft.answers.entries()) {
      const position = studyQuestionIndices.get(draft.questions[index]);
      if (typeof response.passed !== "boolean" || position in studyHistory) continue;
      studyHistory[position] = response.passed;
      changed = true;
    }
  }
  if (changed) saveStudyHistory();
}

function rememberAnswer(question, passed) {
  const index = studyQuestionIndices.get(question);
  if (index === undefined) return;
  Object.assign(studyHistory, readStudyHistory(), { [index]: passed });
  saveStudyHistory();
}

function goToQuestion(index) {
  attempt.index = index;
  renderQuestion();
}

function confirmRestart(triggerId, headingText, actionText, onConfirm) {
  const heading = element("h3", "result question", headingText);
  const message = element("p", "", "Ответы текущей попытки будут удалены. Лучший результат сохранится.");
  const actions = element("div", "quiz-actions");
  const cancel = button("Продолжить попытку", "button");
  cancel.id = "cancel-restart";
  cancel.addEventListener("click", () => {
    renderQuestion();
    quizBody.querySelector("#" + triggerId).focus();
  });
  const restart = button(actionText, "button primary");
  restart.addEventListener("click", onConfirm);
  actions.append(cancel, restart);
  quizBody.replaceChildren(heading, message, actions);
  cancel.focus();
}

function shuffledQuestions(questions) {
  const shuffled = [...questions];
  for (let index = shuffled.length - 1; index > 0; index--) {
    const other = Math.floor(Math.random() * (index + 1));
    [shuffled[index], shuffled[other]] = [shuffled[other], shuffled[index]];
  }
  return shuffled;
}

function shuffleQuestions() {
  const { topic, questions, isReview, answers, completed } = attempt;
  const restart = () => {
    const shuffled = shuffledQuestions(questions);
    if (shuffled.every((question, index) => question === questions[index])) shuffled.push(shuffled.shift());
    startQuiz(topic, quizOpener, { questions: shuffled, isReview });
  };
  if (!completed && answers.some(({ selectedIndices }) => selectedIndices.length)) {
    confirmRestart("shuffle-quiz", "Перемешать вопросы и начать заново?", "Перемешать и начать заново", restart);
  } else {
    restart();
  }
}

function renderQuestion(focusFeedback = false) {
  const { topic, questions, index, isReview, completed } = attempt;
  const { prompt, options, correctIndices } = questions[index];
  const response = attempt.answers[index] ?? { selectedIndices: [] };
  attempt.answers[index] = response;
  const submitted = response.passed !== undefined;
  const multiple = correctIndices.length > 1;
  const phase = isReview ? "Повторение · " : topic.isStudy ? "Заучивание · "
    : questions === topic.questions ? "" : "Случайный порядок · ";
  const counter = element("p", "quiz-counter", phase + "Вопрос " + (index + 1) + " из " + questions.length);
  const question = element("h3", "question", prompt);
  question.id = "current-question";
  question.tabIndex = -1;
  const form = element("form");
  const answers = element("fieldset", "answers");
  answers.setAttribute("aria-labelledby", question.id);
  if (multiple) {
    const hint = element("legend", "answer-hint", "Выберите все верные варианты.");
    hint.id = "answer-hint";
    answers.setAttribute("aria-describedby", hint.id);
    answers.append(hint);
  }
  for (const [optionIndex, option] of options.entries()) {
    const label = element("label", "answer");
    const input = element("input");
    input.type = multiple ? "checkbox" : "radio";
    input.name = "answer";
    input.value = String(optionIndex);
    input.checked = response.selectedIndices.includes(optionIndex);
    input.disabled = submitted;
    if (submitted && correctIndices.includes(optionIndex)) {
      label.classList.add("correct");
    } else if (submitted && input.checked) {
      label.classList.add("incorrect");
    }
    label.append(input, element("span", "", letters[optionIndex] + ". " + option));
    answers.append(label);
  }
  form.append(answers);

  const actions = element("div", "quiz-actions");
  if (index > 0) {
    const previous = button("Предыдущий вопрос", "button");
    previous.addEventListener("click", () => goToQuestion(index - 1));
    actions.append(previous);
  }

  let feedback;
  if (submitted) {
    feedback = element("div", "feedback");
    feedback.tabIndex = -1;
    const keyLabel = multiple ? "Правильные ответы — " : "Правильный ответ — ";
    feedback.append(
      element("strong", "", response.passed ? "Верно" : keyLabel + response.correct),
    );
    form.append(feedback);
    const last = index + 1 === questions.length;
    const nextLabel = completed ? "К результату" : "Посмотреть результат";
    const next = button(last ? nextLabel : "Следующий вопрос", "button primary");
    next.addEventListener("click", last ? finishQuiz : () => goToQuestion(index + 1));
    actions.append(next);
    if (completed && !last) {
      const backToResult = button("К результату", "button");
      backToResult.addEventListener("click", finishQuiz);
      actions.append(backToResult);
    }
  } else {
    const check = button("Проверить ответ", "button primary");
    check.type = "submit";
    check.disabled = response.selectedIndices.length === 0;
    actions.append(check);
    answers.addEventListener("change", () => {
      response.selectedIndices = Array.from(answers.querySelectorAll("input:checked"), (input) => Number(input.value));
      check.disabled = response.selectedIndices.length === 0;
      saveDraft();
    });
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const selected = response.selectedIndices;
      if (!selected.length || response.passed !== undefined) return;
      const answer = gradeAnswer(questions[index], selected);
      attempt.answers[index] = answer;
      rememberAnswer(questions[index], answer.passed);
      renderQuestion(true);
    });
  }
  const restart = button("Начать заново", "button");
  restart.id = "restart-quiz";
  restart.addEventListener("click", () => confirmRestart(restart.id, "Начать тест заново?", "Сбросить и начать заново", () => {
    storeDraft(topic, null);
    startQuiz(topic, quizOpener, topic.isStudy ? { questions, isReview } : undefined);
  }));
  actions.append(restart);
  if (questions.length > 1) {
    const shuffle = button("Перемешать вопросы", "button");
    shuffle.id = "shuffle-quiz";
    shuffle.addEventListener("click", shuffleQuestions);
    actions.append(shuffle);
  }
  form.append(actions);
  quizBody.replaceChildren(counter, question, form);
  saveDraft();
  (focusFeedback ? feedback : question).focus();
}

function saveScore(topic, score, total) {
  const previous = results.get(topic.id);
  const best = previous?.total === total ? Math.max(score, previous.score) : score;
  results.set(topic.id, { score: best, total });
  try {
    localStorage.setItem(storageKey, JSON.stringify(Object.fromEntries(results)));
  } catch {
    // The current page keeps the result if browser storage is unavailable.
  }
  renderProgress();
}

function finishQuiz() {
  const { topic, questions, isReview, answers, completed } = attempt;
  const missedQuestions = questions.filter((_, index) => !answers[index].passed);
  const score = answers.length - missedQuestions.length;
  if (!completed) storeDraft(topic, null);
  if (!isReview && !completed && !topic.isStudy) saveScore(topic, score, answers.length);
  attempt.completed = true;

  const result = element("p", "result");
  result.tabIndex = -1;
  result.append(
    element("strong", "", score + " из " + answers.length),
    element("span", "", " верных ответов"),
  );
  const actions = element("div", "quiz-actions");
  const done = button("К оглавлению", missedQuestions.length ? "button" : "button primary");
  const back = button("К вопросам", "button");
  const retry = button(topic.isStudy ? "Повторить этот набор" : "Пройти весь тест заново", "button");
  done.addEventListener("click", () => quiz.close());
  back.addEventListener("click", () => goToQuestion(attempt.index));
  retry.addEventListener("click", () => startQuiz(topic, quizOpener, topic.isStudy ? { questions, isReview } : undefined));
  if (missedQuestions.length) {
    const retryMistakes = button("Повторить ошибки (" + missedQuestions.length + ")", "button primary");
    retryMistakes.addEventListener("click", () => startQuiz(topic, quizOpener, { questions: missedQuestions, isReview: true }));
    actions.append(retryMistakes);
  }
  actions.append(back, done, retry);

  const summary = element("h3", "question", isReview ? "Разбор повторения" : "Разбор ответов");
  const review = element("ol", "review");
  for (const [index, answer] of answers.entries()) {
    const row = element("li");
    const details = element("details");
    const openQuestion = button("Открыть вопрос " + (index + 1), "button");
    openQuestion.addEventListener("click", () => goToQuestion(index));
    details.append(
      element("summary", "", (answer.passed ? "Верно. " : "Ошибка. ") + answer.prompt),
      element("p", "", "Ваш выбор — " + answer.selected),
      element("p", "", "По ключу — " + answer.correct),
      openQuestion,
    );
    row.append(details);
    review.append(row);
  }
  quizBody.replaceChildren(result);
  if (isReview && !missedQuestions.length) {
    quizBody.append(element("p", "feedback", "Все ошибки исправлены."));
  }
  quizBody.append(actions, summary, review);
  result.focus();
}

function studyPool(questions, source) {
  return questions.filter((question) => {
    const outcome = studyHistory[studyQuestionIndices.get(question)];
    if (source === "mistakes") return outcome === false;
    if (source === "unseen") return outcome === undefined;
    if (source === "correct") return outcome === true;
    return true;
  });
}

function createStudyForm(topic, isFullBank = false) {
  const study = {
    id: isFullBank ? "dentistry-study" : topic.id + "-study",
    title: isFullBank ? "Заучивание стоматологии" : "Заучивание: " + topic.title,
    questions: topic.questions,
    isStudy: true,
  };
  const form = document.querySelector("#study-template").content.firstElementChild.cloneNode(true);
  form.id = isFullBank ? "study-form" : study.id + "-form";
  form.setAttribute("aria-label", study.title);
  const source = form.querySelector("[data-study-source]");
  source.id = study.id + "-source";
  form.querySelector("[data-study-source-label]").htmlFor = source.id;
  const start = form.querySelector("[data-study-start]");
  const resume = form.querySelector("[data-study-continue]");
  const cancel = form.querySelector("[data-study-cancel]");
  const availability = form.querySelector("[data-study-availability]");
  let replacing = false;

  const limit = () => Number(form.querySelector('input[name="study-size"]:checked').value);
  const pool = () => studyPool(study.questions, source.value);
  function refresh() {
    const poolSize = pool().length;
    const count = Math.min(poolSize, limit());
    const draft = loadDraft(study);
    if (!draft) replacing = false;
    const questionForms = ["вопрос", "вопроса", "вопросов"];
    const status = count
      ? "В наборе " + quantity(count, questionForms) + " из " + poolSize + " доступных."
      : "В этой группе пока нет вопросов.";
    availability.textContent = replacing ? "Новый набор заменит незавершённое заучивание. " + status : status;
    start.disabled = !count;
    start.textContent = replacing ? "Заменить набор и начать"
      : draft ? "Начать новый набор" : "Начать заучивание";
    resume.hidden = !draft || replacing;
    resume.textContent = draft
      ? "Продолжить заучивание (" + (draft.index + 1) + " из " + draft.questions.length + ")"
      : "Продолжить заучивание";
    cancel.hidden = !replacing;
  }

  form.addEventListener("change", () => {
    replacing = false;
    refresh();
  });
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    Object.assign(studyHistory, readStudyHistory());
    refresh();
    if (start.disabled) return;
    if (loadDraft(study) && !replacing) {
      replacing = true;
      refresh();
      return;
    }
    replacing = false;
    startQuiz(study, start, { questions: shuffledQuestions(pool()).slice(0, limit()) });
  });
  resume.addEventListener("click", () => {
    const draft = loadDraft(study);
    if (draft) showQuiz(draft, resume);
    else refresh();
  });
  cancel.addEventListener("click", () => {
    replacing = false;
    refresh();
    start.focus();
  });
  refreshStudySetups.push(refresh);
  return form;
}

function createStudySection(topic, label) {
  const section = element("details", "study-section");
  section.append(element("summary", "", label), createStudyForm(topic));
  return section;
}

function refreshAllStudySetups() {
  Object.assign(studyHistory, readStudyHistory());
  for (const refresh of refreshStudySetups) refresh();
}

const startMixed = document.querySelector("#start-mixed");
startMixed.addEventListener("click", () => openQuiz(mixedTest, startMixed));
closeQuiz.addEventListener("click", () => quiz.close());
quiz.addEventListener("cancel", (event) => {
  const cancelRestart = quizBody.querySelector("#cancel-restart");
  if (cancelRestart) {
    event.preventDefault();
    cancelRestart.click();
  }
});
quiz.addEventListener("close", () => {
  const topicId = quizOpener?.dataset.topic;
  attempt = undefined;
  renderCatalog(catalog, topics);
  renderCatalog(dentalCatalog, [dentalTest]);
  renderCatalog(extraList, extra);
  renderProgress();
  refreshAllStudySetups();
  const opener = topicId ? document.querySelector('[data-topic="' + topicId + '"]')
    : quizOpener?.hidden ? quizOpener.closest("form")?.querySelector("[data-study-start]") : quizOpener;
  opener?.focus();
});

function updateCounts() {
  const questionCount = allTopics.reduce((total, topic) => total + topic.questions.length, 0);
  document.querySelector("#cover-count").textContent =
    quantity(allTopics.length, ["тема", "темы", "тем"]) + " / " +
    quantity(questionCount, ["вопрос", "вопроса", "вопросов"]);
}
updateCounts();
for (const topic of topics) {
  studySections.set(topic.id, createStudySection(topic, "Заучивание"));
}
document.querySelector("#dental-study").append(createStudyForm(dentalTest, true));
const dentalStudyTopics = document.querySelector("#dental-study-topics");
for (const topic of dentalTopics) {
  dentalStudyTopics.append(createStudySection(topic, topic.title));
}
renderCatalog(catalog, topics);
renderCatalog(dentalCatalog, [dentalTest]);
renderProgress();
importDraftAnswers();
refreshAllStudySetups();

async function loadExtraTests() {
  const response = await fetch("./tests.json", { cache: "no-cache" });
  if (!response.ok) throw Error();
  const entries = await response.json();
  for (const topic of entries) {
    if (!/^custom-[a-f0-9-]{36}$/.test(topic.id) || !topic.questions?.length) continue;
    extra.push(topic);
    allTopics.push(topic);
    topic.questions.forEach((question, i) => studyQuestionIndices.set(question, topic.id + ":" + i));
    studySections.set(topic.id, createStudySection(topic, "Заучивание"));
  }
  Object.assign(studyHistory, readStudyHistory());
  for (const [id, result] of loadResults()) results.set(id, result);
  renderCatalog(extraList, extra);
  document.querySelector("#extra").hidden = !extra.length;
  updateCounts();
  renderProgress();
  refreshAllStudySetups();
}
if (location.protocol !== "file:") loadExtraTests().catch(() => {
  catalog.before(element("p", "", "Не удалось загрузить новые тесты. Обновите страницу."));
});
