const numberFormatter = new Intl.NumberFormat('en-US', { maximumFractionDigits: 6 });

export function formatNumber(number) {
    return numberFormatter.format(number);
}

export function formatCompact(number) {
    for (const [scale, suffix] of [[1e9, 'B'], [1e6, 'M'], [1e3, 'k']]) {
        if (Math.abs(number) >= scale) return `${formatNumber(number / scale)}${suffix}`;
    }
    return formatNumber(number);
}

const categories = ['large', 'small', 'percent'];
const coefficients = [1, 2, 3, 4, 5, 6, 8, 12, 13, 15, 16, 18, 20, 24, 25, 30, 32, 36, 40, 45, 48, 50, 60, 64, 72, 75, 80, 90];
// Only factors of 100 are used as divisors, so answers terminate within six decimals.
const divisors = [2, 4, 5, 10, 20, 25, 50];
const powers = [3, 4, 5, 6, 7];
const percentages = [1, 2, 3, 4, 5, 8, 10, 12, 15, 20, 25, 30, 40, 50, 60, 75];
const smallFactors = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 25, 30, 40, 50, 60, 75, 80, 90, 100];

function pick(values, random) {
    return values[Math.floor(random() * values.length)];
}

function integer(min, max, random) {
    return min + Math.floor(random() * (max - min + 1));
}

function largeProblem(random) {
    const numerator = pick(coefficients, random);
    const denominator = pick(divisors, random);
    const topPower = pick(powers, random);
    const top = numerator * 10 ** topPower;
    // Keep the place values visibly different, even when a coefficient has two digits.
    const bottomPower = pick(powers.filter(power =>
        String(denominator * 10 ** power).length !== String(top).length), random);
    const bottom = denominator * 10 ** bottomPower;
    const commonScale = 10 ** Math.min(topPower, bottomPower);
    return {
        category: 'large', top, bottom, operator: '÷', answer: top / bottom,
        explanation: `Cancel ${formatNumber(commonScale)} from both numbers: ${formatNumber(top / commonScale)} ÷ ${formatNumber(bottom / commonScale)}.`,
    };
}

function smallProblem(random) {
    if (random() < 0.5) {
        const top = pick(smallFactors, random);
        const bottom = top > 20 ? pick([2, 3, 4, 5, 10], random) : integer(2, 12, random);
        return {
            category: 'small', top, bottom, operator: '×', answer: top * bottom,
            explanation: top >= 10 && top % 10 !== 0
                ? `Split ${top} into ${Math.floor(top / 10) * 10} + ${top % 10}, then multiply each part by ${bottom}.`
                : `Think of ${bottom} groups of ${top}.`,
        };
    }
    const bottom = integer(2, 12, random);
    const answer = integer(2, Math.min(12, Math.floor(100 / bottom)), random);
    const top = bottom * answer;
    return {
        category: 'small', top, bottom, operator: '÷', answer,
        explanation: `Reverse the division: ${bottom} × ? = ${top}.`,
    };
}

function percentProblem(random) {
    const top = pick(coefficients, random) * 10 ** pick(powers, random);
    const bottom = pick(percentages, random);
    const shortcuts = {
        1: 'Divide the number by 100.',
        5: 'Find 10% by dividing by 10, then halve it.',
        10: 'Divide the number by 10.',
        20: 'Find 10% by dividing by 10, then double it.',
        25: 'Divide the number by 4.',
        50: 'Halve the number.',
        75: 'Divide the number by 4, then multiply by 3.',
    };
    return {
        category: 'percent', top, bottom, operator: '×', answer: top * bottom / 100,
        explanation: shortcuts[bottom] || `1% is ${formatNumber(top / 100)}; multiply that by ${bottom}.`,
    };
}

export function generateProblem(category = 'mixed', random = Math.random) {
    const selected = category === 'mixed' ? pick(categories, random) : category;
    if (selected === 'large') return largeProblem(random);
    if (selected === 'small') return smallProblem(random);
    if (selected === 'percent') return percentProblem(random);
    throw new RangeError(`Unknown problem category: ${category}`);
}
