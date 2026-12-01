import assert from 'node:assert/strict';
import test from 'node:test';
import { formatCompact, formatNumber, generateProblem } from '../calc/problems.mjs';

function seededRandom(seed = 42) {
    return () => {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        return seed / 2 ** 32;
    };
}

function sequence(...values) {
    return () => {
        assert.ok(values.length, 'The generator requested an unexpected random value');
        return values.shift();
    };
}

test('large-number divisions are correct, easy coefficients with different place values', () => {
    const random = seededRandom();
    let sawFraction = false;
    let sawWholeNumber = false;
    let sawSubOne = false;
    for (let index = 0; index < 10000; index++) {
        const problem = generateProblem('large', random);
        assert.equal(problem.category, 'large');
        assert.equal(problem.operator, '÷');
        assert.ok(problem.top >= 1000 && problem.top <= 900000000);
        assert.ok(problem.bottom >= 1000 && problem.bottom <= 900000000);
        assert.notEqual(String(problem.top).length, String(problem.bottom).length);
        assert.ok(Number(problem.top.toString().replace(/0+$/, '')) <= 90);
        assert.ok(Number(problem.bottom.toString().replace(/0+$/, '')) <= 50);
        assert.equal(problem.answer, problem.top / problem.bottom);
        assert.equal(Number(problem.answer.toFixed(6)), problem.answer, 'Answers must terminate within six decimal places');
        assert.equal(Number(formatNumber(problem.answer).replaceAll(',', '')), problem.answer);
        assert.ok(problem.explanation.length > 0);
        sawFraction ||= !Number.isInteger(problem.answer);
        sawWholeNumber ||= Number.isInteger(problem.answer);
        sawSubOne ||= problem.answer < 1;
    }
    assert.ok(sawFraction && sawWholeNumber && sawSubOne);
});

test('large-number practice includes the requested 1.3M divided by 200k example', () => {
    const problem = generateProblem('large', sequence(8 / 28, 0, 2 / 5, 0.6));
    assert.equal(problem.top, 1300000);
    assert.equal(problem.bottom, 200000);
    assert.equal(problem.answer, 6.5);
    assert.equal(problem.explanation, 'Cancel 100,000 from both numbers: 13 ÷ 2.');
});

test('small practice uses operands from 2 to 100, with both multiplication and exact division', () => {
    const random = seededRandom(99);
    const operations = new Set();
    let sawHundred = false;
    for (let index = 0; index < 10000; index++) {
        const problem = generateProblem('small', random);
        assert.equal(problem.category, 'small');
        for (const operand of [problem.top, problem.bottom]) {
            assert.ok(Number.isInteger(operand) && operand >= 2 && operand <= 100);
        }
        const expected = problem.operator === '×' ? problem.top * problem.bottom : problem.top / problem.bottom;
        assert.equal(problem.answer, expected);
        assert.ok(Number.isInteger(problem.answer));
        assert.ok(problem.explanation.length > 0);
        operations.add(problem.operator);
        sawHundred ||= problem.top === 100;
    }
    assert.deepEqual(operations, new Set(['×', '÷']));
    assert.ok(sawHundred);
});

test('percentages apply to large numbers and yield correct finite answers', () => {
    const random = seededRandom(123);
    const percentages = new Set();
    for (let index = 0; index < 10000; index++) {
        const problem = generateProblem('percent', random);
        assert.equal(problem.category, 'percent');
        assert.equal(problem.operator, '×');
        assert.ok(problem.top >= 1000 && problem.top <= 900000000);
        assert.ok(Number.isInteger(problem.bottom) && problem.bottom >= 1 && problem.bottom <= 100);
        assert.equal(problem.answer, problem.top * problem.bottom / 100);
        assert.ok(Number.isInteger(problem.answer));
        assert.ok(problem.explanation.length > 0);
        percentages.add(problem.bottom);
    }
    for (const percent of [1, 5, 10, 15, 25, 50, 75]) assert.ok(percentages.has(percent));
});

test('mixed practice samples all three categories with a balanced distribution', () => {
    const random = seededRandom(2026);
    const counts = { large: 0, small: 0, percent: 0 };
    for (let index = 0; index < 12000; index++) counts[generateProblem('mixed', random).category]++;
    for (const count of Object.values(counts)) assert.ok(count > 3600 && count < 4400);
});

test('valid random boundary values generate finite positive answers in every category', () => {
    for (const category of ['mixed', 'large', 'small', 'percent']) {
        for (const sample of [0, 0.5, 1 - Number.EPSILON]) {
            const problem = generateProblem(category, () => sample);
            assert.ok(Number.isFinite(problem.answer) && problem.answer > 0);
            assert.ok(Number.isFinite(problem.top) && Number.isFinite(problem.bottom));
        }
    }
    assert.throws(() => generateProblem('unknown'), RangeError);
});

test('number formatting preserves place values and fractional answers without floating-point noise', () => {
    assert.equal(formatNumber(1300000), '1,300,000');
    assert.equal(formatNumber(6.5), '6.5');
    assert.equal(formatNumber(0.000025), '0.000025');
    assert.equal(formatNumber(0.1 + 0.2), '0.3');
    assert.equal(formatCompact(1300000), '1.3M');
    assert.equal(formatCompact(200000), '200k');
    assert.equal(formatCompact(1500), '1.5k');
    assert.equal(formatCompact(1000000000), '1B');
    assert.equal(formatCompact(6.5), '6.5');
    assert.equal(formatCompact(0), '0');
});
