import { generateProblem, formatNumber, formatCompact } from './problems.mjs';

const elements = Object.fromEntries([
    'modes', 'category', 'problem-count', 'problem-announcement', 'compact',
    'top', 'operator', 'bottom', 'suffix', 'result', 'explanation', 'show-answer', 'skip',
].map(id => [id, document.getElementById(id)]));

const categoryNames = {
    large: 'Large numbers',
    small: 'Multiply & divide',
    percent: 'Percentages',
};

let mode = 'mixed';
let problem;
let problemCount = 0;
let revealed = false;

function nextProblem() {
    let next;
    // Avoid getting the same question immediately after skipping or changing mode.
    for (let attempt = 0; attempt < 20; attempt++) {
        next = generateProblem(mode);
        if (!problem || next.category !== problem.category || next.top !== problem.top ||
            next.bottom !== problem.bottom || next.operator !== problem.operator) break;
    }

    problem = next;
    problemCount++;
    revealed = false;
    const percentage = problem.category === 'percent';
    const operation = percentage ? 'percent of' : problem.operator === '×' ? 'times' : 'divided by';
    const spokenProblem = percentage
        ? `${formatNumber(problem.bottom)} ${operation} ${formatNumber(problem.top)}`
        : `${formatNumber(problem.top)} ${operation} ${formatNumber(problem.bottom)}`;

    elements.category.textContent = categoryNames[problem.category];
    elements['problem-count'].textContent = `Problem ${problemCount}`;
    elements.top.textContent = formatNumber(problem.top);
    elements.bottom.textContent = formatNumber(problem.bottom);
    elements.operator.textContent = problem.operator;
    elements.suffix.textContent = percentage ? '%' : '';
    elements.compact.textContent = percentage
        ? `${formatNumber(problem.bottom)}% of ${formatCompact(problem.top)}`
        : `${formatCompact(problem.top)} ${problem.operator} ${formatCompact(problem.bottom)}`;
    elements.result.textContent = '?';
    elements.explanation.textContent = 'Work it out in your head, then reveal the answer.';
    elements['show-answer'].textContent = 'Show answer';
    elements['problem-announcement'].textContent = `Problem ${problemCount}. ${spokenProblem}.`;
}

elements['show-answer'].addEventListener('click', () => {
    if (revealed) {
        nextProblem();
        return;
    }
    revealed = true;
    elements.result.textContent = formatNumber(problem.answer);
    elements.explanation.textContent = `Answer: ${formatNumber(problem.answer)}. ${problem.explanation}`;
    elements['show-answer'].textContent = 'Next problem';
});

elements.skip.addEventListener('click', nextProblem);
elements.modes.addEventListener('change', event => {
    if (event.target.name !== 'mode') return;
    mode = event.target.value;
    nextProblem();
});

nextProblem();
elements.modes.disabled = false;
elements['show-answer'].disabled = false;
elements.skip.disabled = false;
