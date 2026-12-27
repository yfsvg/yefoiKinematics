// All the IK solvers, FK uses them too for dragging
// joints + target in, new angles out. Never touches the page

// Joint:  { theta, length, min, max, canMove }, radians, relative to the last link
// Target: { x, y, phi }, phi null = position only








const solverNames = {
    analytical: "Analytical",
    transpose: "Transpose",
    pseudoinverse: "Pseudoinverse",
    dls: "Damped LS",
    ccd: "CCD",
    fabrik: "FABRIK"
};



const DEFAULT_SOLVER_SETTINGS = {
    maxIterations: 100,
    tolerance: 0.001,
    damping: 0.5, // dls only
    stepSize: 1 // transpose only
};








// points[i] = where joint i pivots, last one = end effector
function getSolverPoints(joints) {
    const points = [{ x: 0, y: 0 }];
    let progressiveAngle = 0;

    joints.forEach((joint, i) => {
        progressiveAngle += joint.theta;
        points.push({
            x: points[i].x + joint.length * Math.cos(progressiveAngle),
            y: points[i].y + joint.length * Math.sin(progressiveAngle)
        });
    });

    return points;
}








// Which way the end effector points
function getSolverPhi(joints) {
    return joints.reduce((total, joint) => total + joint.theta, 0);
}








function copyJoints(joints) {
    return joints.map(joint => ({ ...joint }));
}








// No phi target = phi error stays 0
function getSolverError(joints, target) {
    const end = getSolverPoints(joints).at(-1);
    let phi = 0;

    if (target.phi !== null) {
        phi = wrapAngle(target.phi - getSolverPhi(joints));
    }

    return { x: target.x - end.x, y: target.y - end.y, phi };
}



function getErrorSize(error) {
    return Math.hypot(error.x, error.y, error.phi);
}



// Error as a list, 3rd row only if phi matters
function getErrorVector(error, target) {
    if (target.phi !== null) {
        return [error.x, error.y, error.phi];
    }
    return [error.x, error.y];
}








function rotateJoint(joint, change) {
    if (!joint.canMove) {
        return
    }

    const wrapped = wrapAngle(joint.theta + change);
    joint.theta = clamp(wrapped, joint.min, joint.max);
}








// SOLVER 1: Analytical (2-link)
// base, elbow, target = triangle with 3 known sides, so law of cosines
function getAnalyticalAngles(L1, L2, target, elbowUp) {
    const distanceSquared = target.x ** 2 + target.y ** 2;



    // Elbow angle
    let cosTheta2 = 1;
    if (L1 * L2 > 0) {
        cosTheta2 = (distanceSquared - L1 ** 2 - L2 ** 2) / (2 * L1 * L2);
    }

    // Out of reach = past -1 to 1, clamp so it gets as close as it can
    let theta2 = Math.acos(clamp(cosTheta2, -1, 1));
    if (elbowUp) {
        theta2 = -theta2; // the other elbow
    }



    // Angle to the target minus what the elbow adds
    const targetAngle = Math.atan2(target.y, target.x);
    const elbowOffset = Math.atan2(L2 * Math.sin(theta2), L1 + L2 * Math.cos(theta2));
    const theta1 = targetAngle - elbowOffset;

    return { distance: Math.sqrt(distanceSquared), cosTheta2, theta1, theta2, targetAngle, elbowOffset };
}








// Exactly 2 joints, or 3 with phi
function canSolveAnalytical(joints, target) {
    const neededJoints = target.phi === null ? 2 : 3;
    return joints.length == neededJoints && joints.every(joint => joint.canMove);
}



function solveAnalytical(joints, target, elbowUp) {
    const { arm, goal, last } = splitWrist(joints, target);
    const { theta1, theta2 } = getAnalyticalAngles(arm[0].length, arm[1].length, goal, elbowUp);

    // rotateJoint wants a change, not an angle
    rotateJoint(arm[0], theta1 - arm[0].theta);
    rotateJoint(arm[1], theta2 - arm[1].theta);
    finishWrist(arm, last, target);
}








// Phi for the solvers that only do positions (analytical, CCD, FABRIK)
// aim the rest of the arm at the wrist, turn the last link after
function splitWrist(joints, target) {
    const last = joints.at(-1);

    if (target.phi === null || joints.length < 2 || !last.canMove) {
        return { arm: joints, goal: target, last: null };
    }

    return {
        arm: joints.slice(0, -1),
        goal: { x: target.x - last.length * Math.cos(target.phi), y: target.y - last.length * Math.sin(target.phi) },
        last
    };
}



function finishWrist(arm, last, target) {
    if (last) {
        rotateJoint(last, target.phi - getSolverPhi(arm) - last.theta);
    }
}








// One column per joint: where the end goes if only that joint turns
// 3rd row is phi, always 1
function getJacobian(joints, useOrientation = false) {
    const points = getSolverPoints(joints);
    const end = points.at(-1);

    return joints.map((joint, i) => {
        let column = [-(end.y - points[i].y), end.x - points[i].x, 1];

        if (!joint.canMove) {
            column = [0, 0, 0]; // locked
        }

        return useOrientation ? column : column.slice(0, 2);
    });
}








// J Jᵀ, 2x2 or 3x3 with phi
function getJJT(jacobian) {
    const size = jacobian[0].length;
    const matrix = [];

    for (let row = 0; row < size; row++) {
        matrix.push([]);
        for (let col = 0; col < size; col++) {
            matrix[row].push(jacobian.reduce((total, column) => total + column[row] * column[col], 0));
        }
    }

    return matrix;
}








// Jᵀ times a vector = how much to turn each joint
function getJacobianTransposeTurns(jacobian, vector) {
    return jacobian.map(column => column.reduce((total, value, row) => total + value * vector[row], 0));
}



// Returns the turns before limits cut them off
function applyTurns(joints, turns) {
    joints.forEach((joint, i) => rotateJoint(joint, turns[i]));
    return turns;
}








// SOLVER 2: Jacobian transpose, Δθ = α Jᵀ e
// joints that help more turn more
function getTransposeAlpha(jacobian, errorVector) {
    // Where the end goes with alpha = 1, then pick the alpha that lands closest
    const move = multiplyMatrixVector(getJJT(jacobian), errorVector);
    const moveSquared = move.reduce((total, value) => total + value ** 2, 0);

    if (moveSquared < 1e-12) {
        return 0
    }
    return errorVector.reduce((total, value, i) => total + value * move[i], 0) / moveSquared;
}



function solveTranspose(joints, target, settings) {
    const errorVector = getErrorVector(getSolverError(joints, target), target);
    const jacobian = getJacobian(joints, target.phi !== null);
    const alpha = getTransposeAlpha(jacobian, errorVector) * settings.stepSize;

    return applyTurns(joints, getJacobianTransposeTurns(jacobian, errorVector.map(value => alpha * value)));
}








// SOLVER 3: Pseudoinverse, Δθ = Jᵀ (J Jᵀ)⁻¹ e
function solvePseudoinverse(joints, target) {
    const errorVector = getErrorVector(getSolverError(joints, target), target);
    const jacobian = getJacobian(joints, target.phi !== null);

    return applyTurns(joints, getJacobianTransposeTurns(jacobian, solveSymmetric(getJJT(jacobian), errorVector)));
}








// SOLVER 4: Damped least squares, Δθ = Jᵀ (J Jᵀ + λ²I)⁻¹ e
// pseudoinverse but λ² stops it from blowing up
function getDampedJJT(jacobian, damping) {
    return getJJT(jacobian).map((row, i) => row.map((value, j) => i == j ? value + damping ** 2 : value));
}



function solveDampedLeastSquares(joints, target, settings) {
    const errorVector = getErrorVector(getSolverError(joints, target), target);
    const jacobian = getJacobian(joints, target.phi !== null);
    const damped = getDampedJJT(jacobian, settings.damping);

    return applyTurns(joints, getJacobianTransposeTurns(jacobian, solveSymmetric(damped, errorVector)));
}








// SOLVER 5: CCD
// last joint to first, each one points the end at the target
// record is only for the step view
function solveCCD(joints, target, record = []) {
    const { arm, goal, last } = splitWrist(joints, target);
    const before = joints.map(joint => joint.theta);

    for (let i = arm.length - 1; i >= 0; i--) {
        const points = getSolverPoints(arm); // redo, the last turn moved everything
        const pivot = points[i];
        const end = points.at(-1);

        const endAngle = Math.atan2(end.y - pivot.y, end.x - pivot.x);
        const targetAngle = Math.atan2(goal.y - pivot.y, goal.x - pivot.x);

        if (arm[i].canMove) {
            record[i] = { points, pivot, end, goal, endAngle, turn: wrapAngle(targetAngle - endAngle) };
        }
        rotateJoint(arm[i], targetAngle - endAngle);
    }

    finishWrist(arm, last, target);
    return joints.map((joint, i) => wrapAngle(joint.theta - before[i]));
}








// SOLVER 6: FABRIK
// no angles, just drags points. Target back to base, then base forward
function getFabrikPasses(joints, target) {
    const points = getSolverPoints(joints);



    // Same direction, but exactly one link away
    function pullPoint(from, to, length) {
        const direction = Math.atan2(to.y - from.y, to.x - from.x);
        return { x: from.x + length * Math.cos(direction), y: from.y + length * Math.sin(direction) };
    }



    // Backward
    points[joints.length] = { x: target.x, y: target.y };
    for (let i = joints.length - 1; i >= 0; i--) {
        points[i] = pullPoint(points[i + 1], points[i], joints[i].length);
    }
    const backward = [...points];



    // Forward
    points[0] = { x: 0, y: 0 };
    for (let i = 0; i < joints.length; i++) {
        points[i + 1] = pullPoint(points[i], points[i + 1], joints[i].length);
    }

    return { backward, forward: points };
}



function solveFABRIK(joints, target) {
    const { arm, goal, last } = splitWrist(joints, target);
    const before = joints.map(joint => joint.theta);
    const points = getFabrikPasses(arm, goal).forward;

    // Points back to angles
    let progressiveAngle = 0;
    arm.forEach((joint, i) => {
        const linkAngle = Math.atan2(points[i + 1].y - points[i].y, points[i + 1].x - points[i].x); // world angle
        rotateJoint(joint, linkAngle - progressiveAngle - joint.theta);
        progressiveAngle += joint.theta;
    });

    finishWrist(arm, last, target);
    return joints.map((joint, i) => wrapAngle(joint.theta - before[i]));
}








// One iteration, returns how much each joint wanted to turn
function stepSolver(method, joints, target, settings) {
    if (method == "transpose") {
        return solveTranspose(joints, target, settings);
    } else if (method == "pseudoinverse") {
        return solvePseudoinverse(joints, target);
    } else if (method == "dls") {
        return solveDampedLeastSquares(joints, target, settings);
    } else if (method == "ccd") {
        return solveCCD(joints, target);
    } else {
        return solveFABRIK(joints, target);
    }
}








// Loops the solver until it's close enough or out of tries
// history = angles per iteration (trail), errors = error per iteration (chart)
function runSolver(method, joints, target, settings, iterationLimit) {
    const result = {
        iterations: 0,
        history: [joints.map(joint => joint.theta)],
        errors: [getErrorSize(getSolverError(joints, target))],
        movement: 0, // all turning added up, radians
        biggestTurn: 0 // biggest single turn, before limits
    };



    function record() {
        const last = result.history.at(-1);
        const now = joints.map(joint => joint.theta);

        now.forEach((theta, i) => result.movement += Math.abs(wrapAngle(theta - last[i])));
        result.iterations++;
        result.history.push(now);
        result.errors.push(getErrorSize(getSolverError(joints, target)));
    }



    // Analytical is one and done
    if (method == "analytical") {
        solveAnalytical(joints, target, settings.elbowUp);
        record();
        return result;
    }



    // Everything else loops
    while (result.iterations < iterationLimit && result.errors.at(-1) > settings.tolerance) {
        const turns = stepSolver(method, joints, target, settings);
        result.biggestTurn = Math.max(result.biggestTurn, ...turns.map(Math.abs));
        record();
    }

    return result;
}








// Self motion: joints turn, end stays put. Needs extra joints
// (I - J⁺J) removes whatever would move the end
// wanted = last direction, so it keeps going the same way
function moveInNullSpace(joints, target, amount, wanted) {
    const jacobian = getJacobian(joints, target.phi !== null);
    const before = joints.map(joint => joint.theta);



    // How much it would move the end, and the turns that cancel that
    const endMotion = jacobian[0].map((value, row) => jacobian.reduce((total, column, i) => total + column[row] * wanted[i], 0));
    const correction = getJacobianTransposeTurns(jacobian, solveSymmetric(getJJT(jacobian), endMotion));
    let direction = wanted.map((value, i) => joints[i].canMove ? value - correction[i] : 0);
    const size = Math.hypot(...direction);

    if (size < 1e-6) {
        return null
    }
    direction = direction.map(value => value / size);
    applyTurns(joints, direction.map(value => value * amount));



    // It drifts a bit, pull the end back
    for (let i = 0; i < 5; i++) {
        solvePseudoinverse(joints, target);
    }

    // Hit a joint limit, undo
    if (getErrorSize(getSolverError(joints, target)) > 0.005) {
        joints.forEach((joint, i) => joint.theta = before[i]);
        return null
    }
    return direction
}
