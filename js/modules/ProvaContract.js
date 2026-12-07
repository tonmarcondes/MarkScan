// Generated from Prova Customizável frontend/src/features/markscan/contract.ts. Keep in sync.
/** Versioned, deterministic print/reader contract. No question text, identity or tokens. */
export const FORMAT = 'prova-markscan-v1';
export function validateDocument(value) {
    if (!value || value.format !== FORMAT || typeof value.id !== 'string' || !value.id.length || value.id.length > 200 || typeof value.title !== 'string' || value.title.length > 240 || !Array.isArray(value.questions) || value.questions.length < 1 || value.questions.length > 200)
        throw Error('Documento OMR inválido (1 a 200 questões).');
    const questions = value.questions.map((q) => { if (!q || !Number.isInteger(q.choices) || q.choices < 2 || q.choices > 6 || !Number.isInteger(q.answer) || q.answer < 0 || q.answer >= q.choices)
        throw Error('Cada questão precisa de 2 a 6 alternativas e uma resposta correta. Revise o curso; nenhuma alternativa será cortada.'); return { choices: q.choices, answer: q.answer }; });
    return { format: FORMAT, id: value.id, title: value.title, questions };
}
export function fromModel(model, id) {
    return validateDocument({ format: FORMAT, id: id || model.examHeader?.registryId || model.examHeader?.testId, title: String(model.examHeader?.trainingName || 'Prova') + ' · ' + String(model.examHeader?.testId || ''), questions: model.questions.map((q) => {
            const correct = q.choices.map((c, i) => ({ i, correct: typeof q.correctChoice === 'string' ? c.pick === q.correctChoice : c.isCorrect === true })).filter((c) => c.correct);
            return { choices: q.choices.length, answer: correct.length === 1 ? correct[0].i : -1 };
        }) });
}
export function buildPages(input) {
    const doc = validateDocument(input), pages = [];
    for (let offset = 0; offset < doc.questions.length; offset += 80) {
        const questions = doc.questions.slice(offset, offset + 80), rows = questions.length, cols = Math.max(...questions.map(q => q.choices));
        const lines = Math.ceil(rows / 4), width = 1104, height = 64 + lines * 38, positions = [];
        for (let q = 0; q < rows; q++)
            for (let c = 0; c < cols; c++)
                positions.push([(Math.floor(q / lines) * 276 + 62 + c * 34) / width, (47 + (q % lines) * 38) / height]);
        const markers = [[24, 16], [1072, 16], [1064, height - 16], [48, height - 16]].map(([x, y], id) => ({ id, x, y, width: 8 * (3 + id * 2), height: 8 }));
        pages.push({ description: doc.title + ' · página ' + (pages.length + 1) + '/' + Math.ceil(doc.questions.length / 80) + ' · questões ' + (offset + 1) + '–' + (offset + rows), answers: questions.map(q => q.answer), imageSize: { width, height }, layout: { rows, cols, positions, optionCounts: questions.map(q => q.choices) }, region: { shape: 'circle', width: 24 / width, height: 24 / height }, threshold: 128, alignment: { type: 'solid-v1', width, height, markerSize: 8, markers }, integration: { format: FORMAT, documentId: doc.id, page: pages.length + 1, pages: Math.ceil(doc.questions.length / 80), offset, total: doc.questions.length } });
    }
    return pages;
}
export function answerAreaSVG(page, key = false) {
    const { width, height } = page.imageSize, { rows, cols, positions, optionCounts } = page.layout;
    let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><rect width="100%" height="100%" fill="white"/>`;
    for (const m of page.alignment.markers)
        svg += `<rect x="${m.x - m.width / 2}" y="${m.y - 4}" width="${m.width}" height="8" fill="black"/>`;
    for (let q = 0; q < rows; q++) {
        const [nx, ny] = positions[q * cols], x = nx * width, y = ny * height;
        svg += `<rect x="${x - 48}" y="${y - 15}" width="30" height="30" fill="#ddd"/><text x="${x - 33}" y="${y + 6}" text-anchor="middle" font-family="Arial" font-size="18" fill="black">${page.integration.offset + q + 1}</text>`;
        for (let c = 0; c < optionCounts[q]; c++) {
            const [cx, cy] = positions[q * cols + c];
            svg += `<circle cx="${cx * width}" cy="${cy * height}" r="15" fill="${key && page.answers[q] === c ? 'black' : 'white'}" stroke="black" stroke-width="1"/><text x="${cx * width}" y="${cy * height + 5}" text-anchor="middle" font-family="Arial" font-size="16" fill="#b0b0b0">${String.fromCharCode(97 + c)}</text>`;
        }
    }
    return svg + '</svg>';
}
