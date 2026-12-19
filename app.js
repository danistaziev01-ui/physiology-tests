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
const bioCatalog = document.querySelector("#bio-chapters");
const dentalTest = {
  id: "dentistry-semester-3",
  title: "Все вопросы по стоматологии",
  questions: dentalTopics.flatMap(({ questions }) => questions),
};
const studySections = new Map();
const refreshStudySetups = [];
const studyQuestionIndices = new Map(
  [...dentalTest.questions, ...topics.flatMap(({ questions }) => questions), ...bioTest.questions].map((question, index) => [question, index]),
);
const allTopics = [...topics, dentalTest, bioTest];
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
  for (const topic of [...allTopics, ...dentalTopics, mixedTest]) {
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

function questionHeading(tag, className, q, prefix = "") {
  const heading = element(tag, className, prefix + q.prompt);
  for (const src of q.figures || []) {
    const img = element("img");
    img.src = src;
    img.alt = "Иллюстрация к заданию по биохимии";
    img.style.cssText = "display:block;max-width:100%;height:auto;margin:.8rem auto;background:white;padding:5px";
    heading.append(img);
  }
  return heading;
}

function renderQuestion(focusFeedback = false) {
  const { topic, questions, index, isReview, completed } = attempt;
  const { options, correctIndices } = questions[index];
  const response = attempt.answers[index] ?? { selectedIndices: [] };
  attempt.answers[index] = response;
  const submitted = response.passed !== undefined;
  const multiple = correctIndices.length > 1;
  const phase = isReview ? "Повторение · " : topic.isStudy ? "Заучивание · "
    : questions === topic.questions ? "" : "Случайный порядок · ";
  const counter = element("p", "quiz-counter", phase + "Вопрос " + (index + 1) + " из " + questions.length);
  const question = questionHeading("h3", "question", questions[index]);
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
      questionHeading("summary", "", questions[index], answer.passed ? "Верно. " : "Ошибка. "),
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
  if (topic === bioTest) {
    const largest = form.querySelector('input[value="500"]');
    largest.value = String(topic.questions.length);
    largest.nextElementSibling.textContent = largest.value;
  }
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
  const refreshGames = setupGames(form, study, source, limit);
  function refresh() {
    refreshGames();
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
  renderCatalog(bioCatalog, [bioTest]);
  renderCatalog(dentalCatalog, [dentalTest]);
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
document.querySelector("#bio-study").append(createStudyForm(bioTest));
const dentalStudyTopics = document.querySelector("#dental-study-topics");
for (const topic of dentalTopics) {
  dentalStudyTopics.append(createStudySection(topic, topic.title));
}
renderCatalog(catalog, topics);
renderCatalog(bioCatalog, [bioTest]);
renderCatalog(dentalCatalog, [dentalTest]);
renderProgress();
importDraftAnswers();
refreshAllStudySetups();

// Separate queues keep short practice sessions independent of test attempts.
function setupGames(form, study, source, limit) {
  const panel = element("div", "games");
  panel.append(element("h4", "", "Тренировки"));
  form.append(panel);
  const modes = [
    ["cards", "Вспомни сам", "Откройте ответ и оцените себя. Забытые карточки вернутся раньше."],
    ["speed", "Раунд на 5 минут", "В режиме «Все вопросы» чередуются новые вопросы и ошибки, затем знакомые."],
    ["errors", "Дожми ошибки", "Только ошибки раздела. Ответьте верно дважды подряд на каждый вопрос."]
  ];
  const refreshers = modes.map(([mode, name, hint]) => {
    const key = "stomat-practice-v1:" + study.id + ":" + mode;
    const row = element("div", "game-row");
    const launch = button(name, "button");
    const description = element("span", "", hint);
    row.append(launch, description);
    panel.append(row);
    let state;
    try {
      const saved = JSON.parse(localStorage.getItem(key));
      if (Array.isArray(saved?.queue) && saved.queue.every(i => Number.isInteger(i) && study.questions[i])) state = saved;
    } catch {}
    function persist() {
      try {
        if (state) localStorage.setItem(key, JSON.stringify(state));
        else localStorage.removeItem(key);
      } catch { description.textContent = "Сохранение доступно только до обновления страницы."; }
    }
    const pool = group => studyPool(study.questions, group);
    function makeQueue() {
      let list;
      if (mode === "speed" && source.value === "all") {
        const a = shuffledQuestions(pool("unseen")), b = shuffledQuestions(pool("mistakes"));
        list = [];
        while (a.length || b.length) {
          if (a.length) list.push(a.pop());
          if (b.length) list.push(b.pop());
        }
        list.push(...shuffledQuestions(pool("correct")));
      } else list = shuffledQuestions(pool(mode === "errors" ? "mistakes" : source.value));
      return list.slice(0,limit()).map(q => study.questions.indexOf(q));
    }
    launch.onclick = () => {
      if (!state) {
        const queue = makeQueue();
        if (!queue.length) return;
        state = {queue,total:queue.length,streak:{},hits:0,turns:0,missed:[],remaining:300000};
      }
      quizOpener = launch;
      quizTitle.textContent = name;
      quiz.showModal();
      playPractice(study, mode, state, persist, () => { state = null; persist(); });
    };
    return () => {
      const available = pool(mode === "errors" ? "mistakes" : source.value).length;
      launch.disabled = !state && !available;
      launch.textContent = state ? (state.queue.length ? "Продолжить · " : "Итог · ") + name : name;
      description.textContent = launch.disabled ? (mode === "errors" ? "Ошибок в этом разделе пока нет." : "В выбранной группе нет вопросов.") :
        state ? "Осталось " + state.queue.length + " из " + state.total + ". " + hint : hint;
    };
  });
  return () => refreshers.forEach(fn => fn());
}

function playPractice(study, mode, state, persist, clear) {
  const cards = mode === "cards", timed = mode === "speed";
  const deadline = Date.now() + state.remaining;
  let timer, done = false;
  const clock = element("strong", "game-time");
  const queue = state.queue;
  function save() {
    if (timed) state.remaining = Math.max(0,deadline-Date.now());
    persist();
  }
  window.addEventListener("pagehide", save);
  quiz.addEventListener("close", () => {
    window.removeEventListener("pagehide", save);
    clearInterval(timer);
    if (!done) save();
  }, {once:true});
  function action(label, fn, primary = false) {
    const control = button(label, primary ? "button primary" : "button");
    control.onclick = fn;
    return control;
  }
  function show(...nodes) {
    quizBody.replaceChildren(...nodes);
    quiz.scrollTop = 0;
    quizTitle.tabIndex = -1;
    quizTitle.focus();
  }
  function finish() {
    window.removeEventListener("pagehide", save);
    done = true;
    clearInterval(timer);
    clear();
    const result = element("div", "result");
    const completed = state.total - queue.length;
    result.append(element("strong", "", timed && queue.length ? "Время вышло" : "Готово!"),
      element("p", "", cards ? "Вспомнили без подсказки — " + completed + " из " + state.total + ". Показов — " + state.turns :
      timed ? "Верно — " + state.hits + " из " + state.turns + ". Осталось без ответа — " + queue.length :
      "Закреплено вопросов — " + completed + ". Всего ответов — " + state.turns));
    const review = element("div","review");
    if (state.missed.length) {
      review.append(element("h3","question",timed ? "Что повторить" : "Было сложно"));
      for (const i of state.missed) {
        const q = study.questions[i], item = element("details");
        item.append(questionHeading("summary","",q),element("p","",gradeAnswer(q,[]).correct));
        review.append(item);
      }
    }
    show(result, action("К разделу", () => quiz.close(), true), review);
  }
  function tick() {
    const left = Math.ceil((deadline-Date.now())/1000);
    if (left <= 0) return finish();
    clock.textContent = Math.floor(left/60) + ":" + String(left%60).padStart(2,"0");
  }
  function record(pass, distance) {
    const i = queue.shift();
    state.turns++;
    if (pass) state.hits++;
    else if (!state.missed.includes(i)) state.missed.push(i);
    if (!cards) rememberAnswer(study.questions[i],pass);
    if (mode === "errors") state.streak[i] = pass ? (state.streak[i] || 0)+1 : 0;
    if ((cards && !pass) || (mode === "errors" && state.streak[i]<2)) queue.splice(distance,0,i);
    save();
  }
  function render() {
    if (!queue.length || (timed && Date.now()>=deadline)) return finish();
    const i = queue[0], q = study.questions[i];
    const count = state.total-queue.length;
    const info = element("p","quiz-counter",study.title + " · " + count + " из " + state.total +
      (mode==="errors" ? " · Серия " + (state.streak[i]||0) + "/2" : ""));
    if (timed) info.prepend(clock);
    const bar = element("progress");
    bar.max = state.total;
    bar.value = count;
    bar.setAttribute("aria-label","Пройдено");
    const question = questionHeading("h3","question",q);
    const body = element("div",cards ? "memory-card" : "game-body");
    const actions = element("div","quiz-actions");
    body.append(question);
    if (cards) {
      actions.append(action("Показать ответ", () => {
        for (const j of q.correctIndices) body.append(element("p","memory-answer",q.options[j]));
        actions.replaceChildren(...["Забыл","Сомневаюсь","Помню"].map((label,j) =>
          action(label, () => { record(j===2,j===0 ? 2 : 5); render(); }, j===2)));
        actions.firstChild.focus();
      },true));
    } else {
      const answers = element("fieldset","answers");
      const multiple = q.correctIndices.length>1;
      if (multiple) answers.append(element("legend","answer-hint","Выберите все верные варианты."));
      const check = action("Проверить ответ", () => {
        if (timed && Date.now()>=deadline) return finish();
        const selected = inputs.flatMap((input,j) => input.checked ? [j] : []);
        const answer = gradeAnswer(q,selected);
        inputs.forEach((input,j) => {
          input.disabled = true;
          if (q.correctIndices.includes(j)) input.parentElement.classList.add("correct");
          else if (input.checked) input.parentElement.classList.add("incorrect");
        });
        record(answer.passed,3);
        const feedback = element("p","feedback",answer.passed ? "Верно!" + (mode==="errors" ? " Серия " + state.streak[i] + "/2" : "") :
          "Правильный ответ — " + answer.correct);
        feedback.setAttribute("role","status");
        body.append(feedback);
        const next = action(queue.length ? "Дальше" : "Итог",render,true);
        actions.replaceChildren(next);
        next.focus();
      },true);
      check.disabled = true;
      const inputs = q.options.map((option,j) => {
        const label = element("label","answer"), input = element("input");
        input.type = multiple ? "checkbox" : "radio";
        input.name = "practice";
        input.onchange = () => { check.disabled = !inputs.some(el=>el.checked); };
        label.append(input,element("span","",letters[j]+". "+option));
        answers.append(label);
        return input;
      });
      body.append(answers);
      actions.append(check);
    }
    const reset = action("Сбросить тренировку", () => {
      if (confirm("Сбросить только эту тренировку? История ответов сохранится.")) {
        done = true;
        clearInterval(timer);
        clear();
        quiz.close();
      }
    });
    reset.className = "game-reset";
    show(info,bar,body,actions,reset);
  }
  save();
  render();
  if (timed && !done) { timer = setInterval(tick,250); tick(); }
}
