"use strict";

const storageKey = "physiology-journal-results-v1";
const catalog = document.querySelector("#chapters");
const quiz = document.querySelector("#quiz");
const quizTitle = document.querySelector("#quiz-title");
const quizBody = document.querySelector("#quiz-body");
const closeQuiz = document.querySelector("#quiz-close");
const letters = ["А", "Б", "В", "Г", "Д"];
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
let attempt;
let quizOpener;

function loadResults() {
  const loaded = new Map();
  try {
    const stored = JSON.parse(localStorage.getItem(storageKey));
    for (const { id, questions } of [...topics, mixedTest]) {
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

function renderCatalog() {
  catalog.replaceChildren();

  for (const topic of topics) {
    const article = element("article", "chapter");
    const heading = element("h3", "", topic.title);
    const action = button("", "topic");
    action.setAttribute("aria-label", "Открыть тест «" + topic.title + "»");
    action.dataset.topic = topic.id;
    const questionCount = quantity(topic.questions.length, ["вопрос", "вопроса", "вопросов"]);
    const tail = element("span", "topic-tail", questionCount + scoreText(topic));
    const arrow = element("span", "topic-arrow", "↗");
    arrow.setAttribute("aria-hidden", "true");
    tail.append(arrow);
    action.addEventListener("click", () => startQuiz(topic, action));
    article.append(heading, tail, action);
    catalog.append(article);
  }
}

function scoreText(topic) {
  const result = results.get(topic.id);
  if (!result) return "";
  const label = result.total === topic.questions.length ? "Лучший результат" : "Ранее";
  return " · " + label + " " + result.score + " из " + result.total;
}

function renderProgress() {
  const completedTopics = topics.filter(({ id }) => results.has(id)).length;
  document.querySelector("#progress-count").textContent = completedTopics + " из " + topics.length + " тем";
  document.querySelector("#progress-summary").textContent = results.size
    ? "Лучшие результаты сохраняются в этом браузере."
    : "Завершите первый тест, чтобы увидеть результат.";
  const progress = document.querySelector("#progress-bar");
  progress.max = topics.length;
  progress.value = completedTopics;
  document.querySelector("#mixed-summary").textContent =
    quantity(mixedTest.questions.length, ["вопрос", "вопроса", "вопросов"]) + scoreText(mixedTest);
}

function startQuiz(topic, opener = quizOpener, questions = topic.questions) {
  quizOpener = opener;
  attempt = { topic, questions, isReview: questions !== topic.questions, index: 0, answers: [], completed: false };
  quizTitle.textContent = topic.title;
  if (!quiz.open) quiz.showModal();
  renderQuestion();
}

function goToQuestion(index) {
  attempt.index = index;
  renderQuestion();
}

function renderQuestion(focusFeedback = false) {
  const { questions, index, isReview, completed } = attempt;
  const { prompt, options, correctIndices } = questions[index];
  const response = attempt.answers[index] ?? { selectedIndices: [] };
  attempt.answers[index] = response;
  const submitted = response.passed !== undefined;
  const multiple = correctIndices.length > 1;
  const phase = isReview ? "Повторение · " : "";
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
    });
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const selected = response.selectedIndices;
      if (!selected.length || response.passed !== undefined) return;
      const optionText = (optionIndex) => letters[optionIndex] + ". " + options[optionIndex];
      response.prompt = prompt;
      response.correct = correctIndices.map(optionText).join(" / ");
      response.selected = selected.map(optionText).join(" / ");
      response.passed = selected.length === correctIndices.length &&
        selected.every((optionIndex) => correctIndices.includes(optionIndex));
      renderQuestion(true);
    });
  }
  form.append(actions);
  quizBody.replaceChildren(counter, question, form);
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
  if (!isReview && !completed) saveScore(topic, score, answers.length);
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
  const retry = button("Пройти весь тест заново", "button");
  done.addEventListener("click", () => quiz.close());
  back.addEventListener("click", () => goToQuestion(attempt.index));
  retry.addEventListener("click", () => startQuiz(topic));
  if (missedQuestions.length) {
    const retryMistakes = button("Повторить ошибки (" + missedQuestions.length + ")", "button primary");
    retryMistakes.addEventListener("click", () => startQuiz(topic, quizOpener, missedQuestions));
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

const startMixed = document.querySelector("#start-mixed");
startMixed.addEventListener("click", () => startQuiz(mixedTest, startMixed));
closeQuiz.addEventListener("click", () => quiz.close());
quiz.addEventListener("close", () => {
  const topicId = quizOpener?.dataset.topic;
  attempt = undefined;
  renderCatalog();
  const opener = topicId ? catalog.querySelector('[data-topic="' + topicId + '"]') : quizOpener;
  opener?.focus();
});

const questionCount = topics.reduce((total, topic) => total + topic.questions.length, 0);
document.querySelector("#cover-count").textContent =
  quantity(topics.length, ["тема", "темы", "тем"]) + " / " +
  quantity(questionCount, ["вопрос", "вопроса", "вопросов"]);
renderCatalog();
renderProgress();
