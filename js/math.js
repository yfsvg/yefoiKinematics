// Just math, numbers in and numbers out








// Keeps an angle between -pi and pi
function wrapAngle(angle) {
    return Math.atan2(Math.sin(angle), Math.cos(angle));
}








function toDegrees(radians) {
    return radians * 180 / Math.PI;
}



function toRadians(degrees) {
    return degrees * Math.PI / 180;
}








function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
}








// Matrix = list of rows, vector = flat list
function multiplyMatrixVector(matrix, vector) {
    return matrix.map(row => row.reduce((total, value, i) => total + value * vector[i], 0));
}








// Eigenvalues + eigenvectors, symmetric matrices only (Jacobi method)
// biggest first
function getSymmetricEigen(matrix) {
    const size = matrix.length;
    const a = matrix.map(row => [...row]);
    const v = a.map((row, i) => row.map((value, j) => i == j ? 1 : 0));



    for (let sweep = 0; sweep < 50; sweep++) {
        // Biggest number off the diagonal
        let p = 0, q = 1, biggest = 0;
        for (let i = 0; i < size; i++) {
            for (let j = i + 1; j < size; j++) {
                if (Math.abs(a[i][j]) > biggest) {
                    biggest = Math.abs(a[i][j]);
                    p = i;
                    q = j;
                }
            }
        }

        if (biggest < 1e-14) {
            break;
        }



        // Rotate it to 0
        const angle = Math.atan2(2 * a[p][q], a[p][p] - a[q][q]) / 2;
        const cos = Math.cos(angle), sin = Math.sin(angle);

        for (let k = 0; k < size; k++) {
            const kp = a[k][p], kq = a[k][q];
            a[k][p] = cos * kp + sin * kq;
            a[k][q] = -sin * kp + cos * kq;
        }

        for (let k = 0; k < size; k++) {
            const pk = a[p][k], qk = a[q][k];
            a[p][k] = cos * pk + sin * qk;
            a[q][k] = -sin * pk + cos * qk;
        }

        for (let k = 0; k < size; k++) {
            const kp = v[k][p], kq = v[k][q];
            v[k][p] = cos * kp + sin * kq;
            v[k][q] = -sin * kp + cos * kq;
        }
    }



    const order = a.map((row, i) => i).sort((i, j) => a[j][j] - a[i][i]);
    return {
        values: order.map(i => a[i][i]),
        vectors: order.map(i => v.map(row => row[i]))
    };
}








// Pseudoinverse times a vector
// skips the 0 eigenvalues so nothing divides by 0
function solveSymmetric(matrix, vector) {
    const { values, vectors } = getSymmetricEigen(matrix);
    const answer = vector.map(() => 0);

    values.forEach((value, i) => {
        if (value < 1e-9) {
            return
        }

        const amount = vectors[i].reduce((total, part, k) => total + part * vector[k], 0) / value;
        vectors[i].forEach((part, k) => answer[k] += part * amount);
    });

    return answer;
}








// Point to line distance, for clicking links
function getDistanceToSegment(point, a, b) {
    const lengthSquared = (b.x - a.x) ** 2 + (b.y - a.y) ** 2;
    let along = 0;

    if (lengthSquared > 0) {
        along = clamp(((point.x - a.x) * (b.x - a.x) + (point.y - a.y) * (b.y - a.y)) / lengthSquared, 0, 1);
    }

    return Math.hypot(point.x - a.x - along * (b.x - a.x), point.y - a.y - along * (b.y - a.y));
}








// Fake random, spreads evenly and is the same every time so the shading doesn't flicker
function getHalton(index, base) {
    let result = 0, fraction = 1;

    while (index > 0) {
        fraction /= base;
        result += fraction * (index % base);
        index = Math.floor(index / base);
    }

    return result;
}
