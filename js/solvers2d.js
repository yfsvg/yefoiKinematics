// All the IK solvers, moved out of ik2d.js so the FK page can use them too (dragging the end effector)
// nothing in here touches the page: joints and a target go in, the joints come out with new angles

// Joint shape:  { theta, length, min, max, canMove }, all angles in radians and relative to the last link
// Target shape: { x, y, phi }, phi is null when only the position matters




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
    damping: 0.5, // damped least squares only
    stepSize: 1 // jacobian transpose only
};




// fk points[i] is where joint i pivots, the last point is the end effector
function getSolverPoints(joints) {
    // Data format: [{ x, y } ... ], starts at the base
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




// Total angle the end effector points at
function getSolverPhi(joints) {
    return joints.reduce((total, joint) => total + joint.theta, 0);
}




function copyJoints(joints) {
    return joints.map(joint => ({ ...joint }));
}




// phi stays 0 when there is no orientation target, so it never counts towards the error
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

// The jacobian solvers want the error as a list, with a 3rd row only if phi matters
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
// The base, elbow and target make a triangle with 3 known sides, so law of cosines gives the elbow angle directly
function getAnalyticalAngles(L1, L2, target, elbowUp) {
    const distanceSquared = target.x ** 2 + target.y ** 2;

    // Law of cosines solved for the elbow angle, the top part is (distance to target)² minus both links squared
    let cosTheta2 = 1;
    if (L1 * L2 > 0) {
        cosTheta2 = (distanceSquared - L1 ** 2 - L2 ** 2) / (2 * L1 * L2);
    }

    // Out of reach goes past -1 to 1, clamping it makes the arm stretch (or fold) as close as it can
    let theta2 = Math.acos(clamp(cosTheta2, -1, 1));
    if (elbowUp) {
        theta2 = -theta2; // both signs reach the target, this is the other elbow
    }

    // Angle to the target, minus how much the bent elbow throws it off
    const targetAngle = Math.atan2(target.y, target.x);
    const elbowOffset = Math.atan2(L2 * Math.sin(theta2), L1 + L2 * Math.cos(theta2));
    const theta1 = targetAngle - elbowOffset;

    return { distance: Math.sqrt(distanceSquared), cosTheta2, theta1, theta2, targetAngle, elbowOffset };
}




// Position only needs 2 links. With an orientation the 3rd link takes care of phi, so it needs exactly 3
function canSolveAnalytical(joints, target) {
    const neededJoints = target.phi === null ? 2 : 3;
    return joints.length == neededJoints && joints.every(joint => joint.canMove);
}

function solveAnalytical(joints, target, elbowUp) {
    const { arm, goal, last } = splitWrist(joints, target);
    const { theta1, theta2 } = getAnalyticalAngles(arm[0].length, arm[1].length, goal, elbowUp);

    // rotateJoint takes a change, not an angle, so subtract where the joint is now
    rotateJoint(arm[0], theta1 - arm[0].theta);
    rotateJoint(arm[1], theta2 - arm[1].theta);
    finishWrist(arm, last, target);
}




// Orientation trick for the solvers that only understand positions (analytical, CCD, FABRIK)
// if the last link has to point at phi, then we already know where it has to start
// so solve the rest of the arm for that point (the wrist) and turn the last link afterwards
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




// The Jacobian has one column per joint: which way the end effector moves if only that joint turns
// turning any joint turns the end effector by the same amount, that's why the 3rd row is just 1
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




// J Jᵀ is always symmetric, 2x2 for position and 3x3 with orientation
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




// Multiplies Jᵀ by a vector, which gives how much to turn each joint
// also gives back those turns, before the joint limits cut them off
function getJacobianTransposeTurns(jacobian, vector) {
    return jacobian.map(column => column.reduce((total, value, row) => total + value * vector[row], 0));
}

function applyTurns(joints, turns) {
    joints.forEach((joint, i) => rotateJoint(joint, turns[i]));
    return turns;
}




// SOLVER 2: Jacobian transpose, Δθ = α Jᵀ e
// Each joint turns by how much it helps the end move towards the target, scaled by alpha
function getTransposeAlpha(jacobian, errorVector) {
    // how far the end would move with alpha = 1, alpha is then picked so the move lands as close as possible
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




// SOLVER 3: Jacobian pseudoinverse, Δθ = Jᵀ (J Jᵀ)⁻¹ e
function solvePseudoinverse(joints, target) {
    const errorVector = getErrorVector(getSolverError(joints, target), target);
    const jacobian = getJacobian(joints, target.phi !== null);

    return applyTurns(joints, getJacobianTransposeTurns(jacobian, solveSymmetric(getJJT(jacobian), errorVector)));
}




// SOLVER 4: Damped least squares, Δθ = Jᵀ (J Jᵀ + λ²I)⁻¹ e
// the λ² keeps the matrix from ever being close to 0, so it can't blow up like the pseudoinverse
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
// From the last joint back to the first, point each one so the end effector lines up with the target
// record is only for the step view, it remembers what every joint saw right before it turned
function solveCCD(joints, target, record = []) {
    const { arm, goal, last } = splitWrist(joints, target);
    const before = joints.map(joint => joint.theta);

    for (let i = arm.length - 1; i >= 0; i--) {
        const points = getSolverPoints(arm); // has to be redone since the last joint just moved everything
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
// Forgets about angles and just drags the points around, first from the target back and then from the base forward
function getFabrikPasses(joints, target) {
    const points = getSolverPoints(joints);

    // Puts a point exactly one link length away from another, keeping the direction it was already in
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
        const linkAngle = Math.atan2(points[i + 1].y - points[i].y, points[i + 1].x - points[i].x); // world angle of this link
        rotateJoint(joint, linkAngle - progressiveAngle - joint.theta);
        progressiveAngle += joint.theta;
    });

    finishWrist(arm, last, target);
    return joints.map((joint, i) => wrapAngle(joint.theta - before[i]));
}




// One iteration of whichever solver, gives back how much it wanted to turn every joint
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




// Runs the chosen solver over and over until it's close enough or runs out of tries
// history has the angles after every iteration (for the trail), errors the error after every iteration (for the chart)
function runSolver(method, joints, target, settings, iterationLimit) {
    const result = {
        iterations: 0,
        history: [joints.map(joint => joint.theta)],
        errors: [getErrorSize(getSolverError(joints, target))],
        movement: 0, // every joint's turning added up, in radians
        biggestTurn: 0 // the most any joint was told to turn in one go, before limits
    };

    function record() {
        const last = result.history.at(-1);
        const now = joints.map(joint => joint.theta);

        now.forEach((theta, i) => result.movement += Math.abs(wrapAngle(theta - last[i])));
        result.iterations++;
        result.history.push(now);
        result.errors.push(getErrorSize(getSolverError(joints, target)));
    }


    // Analytical isn't iterative, it gets the answer in one go
    if (method == "analytical") {
        solveAnalytical(joints, target, settings.elbowUp);
        record();
        return result;
    }

    // Keep going until the end effector is within tolerance of the target, or we hit the limit
    while (result.iterations < iterationLimit && result.errors.at(-1) > settings.tolerance) {
        const turns = stepSolver(method, joints, target, settings);
        result.biggestTurn = Math.max(result.biggestTurn, ...turns.map(Math.abs));
        record();
    }

    return result;
}




// Self motion: turns the joints without moving the end effector, only works with more joints than needed
// (I - J⁺J) takes any motion and removes the part that would move the end, what's left is the null space
// wanted is the motion to start from, pass in the direction from last time to keep going the same way
function moveInNullSpace(joints, target, amount, wanted) {
    const jacobian = getJacobian(joints, target.phi !== null);
    const before = joints.map(joint => joint.theta);

    // What the wanted motion does to the end effector, and the turns that would cancel it out
    const endMotion = jacobian[0].map((value, row) => jacobian.reduce((total, column, i) => total + column[row] * wanted[i], 0));
    const correction = getJacobianTransposeTurns(jacobian, solveSymmetric(getJJT(jacobian), endMotion));
    let direction = wanted.map((value, i) => joints[i].canMove ? value - correction[i] : 0);
    const size = Math.hypot(...direction);

    if (size < 1e-6) {
        return null
    }
    direction = direction.map(value => value / size);
    applyTurns(joints, direction.map(value => value * amount));

    // The jacobian is only exact for tiny steps, so pull the end back to where it was
    for (let i = 0; i < 5; i++) {
        solvePseudoinverse(joints, target);
    }

    // A joint limit got in the way, undo it
    if (getErrorSize(getSolverError(joints, target)) > 0.005) {
        joints.forEach((joint, i) => joint.theta = before[i]);
        return null
    }
    return direction
}
