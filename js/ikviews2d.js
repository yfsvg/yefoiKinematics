// Everything IK shows besides the robot itself:
// what gets drawn under and over the arm, the analysis panels, and the little charts
// nothing in here moves the arm, that's all in ik2d.js


// One color per solver, the same everywhere (race table + error chart)
const solverColors = {
    analytical: "#257de0",
    transpose: "#f47230",
    pseudoinverse: "#00b894",
    dls: "#f2a600",
    ccd: "#ee7fac",
    fabrik: "#008a17"
};

const TRAIL_POSES = 30; // more than this just turns into a blob
const VECTOR_SCALE = 0.35; // jacobian arrows and the ellipse are speeds, at full size they'd cover everything
const NEAR_SINGULAR_RATIO = 0.02; // short side of the ellipse / long side
const LIMIT_SAMPLES = 40000;




// Under the robot: reachable area, trail and the ghost elbow
function drawIKUnderlay() {
    if (document.getElementById("showReachable").checked && reachableStatus !== "") {
        drawReachableArea();
    }
    if (document.getElementById("showTrail").checked) {
        drawTrail();
    }

    const ghost = getOtherElbow();
    if (ghost) {
        const points = getSolverPoints(ghost);
        drawPath(points, "rgba(0, 0, 0, 0.25)", 6);
        points.slice(1).forEach(point => drawDot(point, 9 * zoom + 3, "rgba(0, 0, 0, 0.2)"));
    }
}




function drawReachableArea() {
    const { x: originX, y: originY } = getCanvasOrigin();
    const area = getLimitedArea();

    c.beginPath();
    c.arc(originX, originY, outerRadius * 100 * zoom, 0, Math.PI * 2, false);
    c.moveTo(originX + innerRadius * 100 * zoom, originY);
    c.arc(originX, originY, innerRadius * 100 * zoom, 0, Math.PI * 2, true);

    // With limits the full ring would be a lie, so only outline it and shade the part that's left
    if (!area) {
        c.fillStyle = superTransparentJointColorsInOrder[reachableStatus];
        c.fill();
    }
    c.lineWidth = 2;
    c.strokeStyle = area ? transparentJointColorsInOrder[reachableStatus] : jointColorsInOrder[reachableStatus];
    c.stroke();

    if (area) {
        const size = area.cellSize * 100 * zoom;

        c.beginPath();
        area.cells.forEach(cell => {
            const [column, row] = cell.split(",").map(Number);
            c.rect(originX + column * size, originY - (row + 1) * size, size, size);
        });
        c.fillStyle = superTransparentJointColorsInOrder[reachableStatus];
        c.fill();
    }
}




// Where the arm can really go with its limits, locks and the ground: try a lot of poses and remember which squares got hit
// gives back null when nothing is limited, then the ring is already exactly right
let limitedArea = null;
let limitedAreaKey = "";

function getLimitedArea() {
    const joints = getSolverJoints();
    const isLimited = bounded || joints.some(joint => !joint.canMove || joint.max - joint.min < Math.PI * 2 - 0.001);

    if (joints.length == 0 || !isLimited) {
        return null
    }

    // Locked joints count with their angle, moving ones don't
    const key = JSON.stringify([bounded, joints.map(joint => [joint.length, joint.min, joint.max, joint.canMove || joint.theta])]);
    if (key == limitedAreaKey) {
        return limitedArea;
    }


    const cellSize = Math.max(0.05, outerRadius / 30);
    const cells = new Set();
    const bases = [2, 3, 5, 7, 11, 13]; // one per joint

    for (let sample = 1; sample <= LIMIT_SAMPLES; sample++) {
        joints.forEach((joint, i) => {
            if (!joint.canMove) {
                return
            }
            let amount = getHalton(sample, bases[i]);

            // The edges of the area come from joints at their limits or fully straight, so aim some samples there
            if (sample % 4 == 1) {
                amount = clamp((amount - 0.5) * 1.6 + 0.5, 0, 1);
            }
            joint.theta = joint.min + amount * (joint.max - joint.min);
            if (sample % 4 == 2 && i > 0 && amount < 0.5) {
                joint.theta = clamp(0, joint.min, joint.max);
            }
        });

        const points = getSolverPoints(joints);
        if (bounded && points.some(point => point.y < -0.001)) {
            continue;
        }
        const end = points.at(-1);
        cells.add(`${Math.floor(end.x / cellSize)},${Math.floor(end.y / cellSize)}`);
    }

    limitedAreaKey = key;
    limitedArea = { cellSize, cells };
    return limitedArea;
}

function isInsideLimitedArea(target) {
    const area = getLimitedArea();
    if (!area) {
        return true
    }

    // One square of slack, the edges are only as sharp as the squares
    const column = Math.floor(target.x / area.cellSize);
    const row = Math.floor(target.y / area.cellSize);
    for (let i = -1; i <= 1; i++) {
        for (let j = -1; j <= 1; j++) {
            if (area.cells.has(`${column + i},${row + j}`)) {
                return true
            }
        }
    }
    return false
}




// Joints with other angles filled in, for drawing a pose the arm isn't in
function getJointsAt(thetas) {
    return getSolverJoints().map((joint, i) => ({ ...joint, theta: thetas[i] }));
}

// The arm after every iteration, older ones are fainter
function drawTrail() {
    if (!lastRun || lastRun.method == "analytical" || lastRun.problem != getProblemKey()) {
        return
    }

    const poses = lastRun.history;
    const skip = Math.max(1, Math.ceil(poses.length / TRAIL_POSES));

    poses.forEach((thetas, i) => {
        if (i % skip != 0) {
            return
        }
        const age = (i + 1) / poses.length;
        const points = getSolverPoints(getJointsAt(thetas));
        drawPath(points, `rgba(37, 125, 224, ${0.12 + age * 0.35})`, 2);
        drawDot(points.at(-1), 3, `rgba(37, 125, 224, ${0.3 + age * 0.6})`);
    });
}




// The other way to bend the elbow for the same target, null if there is none (or if it would give away the quiz)
function getOtherElbow() {
    const joints = getSolverJoints();
    const target = getTarget();

    if (document.getElementById("solverMethod").value != "analytical"
        || document.getElementById("quizToggle").checked
        || !canSolveAnalytical(joints, target)) {
        return null
    }

    solveAnalytical(joints, target, !elbowUp);
    const reachesIt = getErrorSize(getSolverError(joints, target)) < 0.01; // joint limits can block it
    const isStraight = Math.abs(Math.sin(joints[1].theta)) < 0.02; // then both elbows are the same

    if (!reachesIt || isStraight) {
        return null
    }
    return joints;
}




// Over the robot: whatever the analysis dropdown is set to, and the target on top of everything
function drawIKOverlay() {
    const type = document.getElementById("analysisTypeSelect").value;

    if (jointsNow > 0) {
        if (type == "triangle") {
            drawTriangle();
        } else if (type == "jacobian") {
            drawJacobian();
        } else if (type == "solverStep") {
            drawSolverStep();
        }
    }


    // Draw target as a small red circle, drawn even with the ring hidden so you can always grab it
    const target = getTarget();
    if (target.phi !== null) {
        const tip = { x: target.x + 0.6 * Math.cos(target.phi), y: target.y + 0.6 * Math.sin(target.phi) };
        drawArrow(target, tip, "rgb(215, 45, 45)");
    }
    drawDot(target, 6 * zoom + 4, "white");
    drawDot(target, 6 * zoom + 2, jointColorsInOrder[0]);
}




// Everything that has to keep up with the arm but isn't on the canvas
function updateIKPanels() {
    const joints = getSolverJoints();
    const movable = joints.filter(joint => joint.canMove).length;

    // One joint can never move the end in 2 directions, warning about that all the time isn't helpful
    const showChip = movable >= 2 && getManipulability(joints).ratio < NEAR_SINGULAR_RATIO;
    document.getElementById("singularityChip").style.display = showChip ? "" : "none";

    const redundant = isRedundant();
    document.getElementById("selfMotionSlider").disabled = !redundant;
    document.getElementById("selfMotionRow").classList.toggle("disabledOption", !redundant);
    document.getElementById("selfMotionNote").textContent = redundant
        ? "The end effector stays put, only the rest of the arm moves."
        : `Needs at least ${orientationOn ? 4 : 3} unlocked rotational joints${orientationOn ? " with φ on" : ""}.`;

    drawErrorChart();
    drawConfigSpace();
}




// ANALYSIS PANELS
// updateJointAnalysis() in shared2d.js asks here first, the ones FK also has stay over there
const ikAnalysisTypes = ["triangle", "jacobian", "solverStep"];

function isIKAnalysis(type) {
    return ikAnalysisTypes.includes(type);
}

function getIKAnalysisHTML(type) {
    if (jointsNow == 0) {
        return `<p class="smallLabel">Add a joint first</p>`
    }

    if (type == "triangle") {
        return getTriangleHTML();
    } else if (type == "jacobian") {
        return getJacobianHTML();
    } else {
        return getSolverStepHTML();
    }
}




// ANALYTICAL TRIANGLE
// base, elbow and target, null if the arm isn't a 2 link one (or 3 with orientation, then the wrist is the target)
function getTriangle() {
    const { arm, goal } = splitWrist(getSolverJoints(), getTarget());
    if (arm.length != 2 || jointTypes.includes("prismatic")) {
        return null
    }

    const L1 = arm[0].length, L2 = arm[1].length;
    const angles = getAnalyticalAngles(L1, L2, goal, elbowUp);
    const elbow = { x: L1 * Math.cos(angles.theta1), y: L1 * Math.sin(angles.theta1) };
    const reachable = Math.abs(angles.cosTheta2) <= 1 + 1e-9;

    return { L1, L2, goal, elbow, reachable, ...angles };
}

function drawTriangle() {
    const triangle = getTriangle();
    if (!triangle || !triangle.reachable) {
        return
    }

    const { goal, elbow, L1, L2, distance } = triangle;
    const base = { x: 0, y: 0 };
    const corners = [base, elbow, goal].map(worldToScreen);

    c.beginPath();
    corners.forEach(corner => c.lineTo(corner.x, corner.y));
    c.closePath();
    c.fillStyle = "rgba(37, 125, 224, 0.15)";
    c.fill();

    drawPath([base, elbow, goal], "rgb(37, 125, 224)", 3);
    drawPath([base, goal], "rgb(37, 125, 224)", 3, [8, 6]);

    // Side lengths at the middle of every side
    const middle = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
    drawCanvasText(`L1 = ${L1.toFixed(2)}`, middle(base, elbow));
    drawCanvasText(`L2 = ${L2.toFixed(2)}`, middle(elbow, goal));
    drawCanvasText(`d = ${distance.toFixed(2)}`, middle(base, goal));
}

function getTriangleHTML() {
    const triangle = getTriangle();
    if (!triangle) {
        return `<p class="smallLabel">The triangle only works with exactly 2 rotational joints (3 with an orientation). More joints means more corners, and then there's no single answer.</p>`
    }

    const { L1, L2, goal, distance, cosTheta2, theta1, theta2, targetAngle, elbowOffset, reachable } = triangle;
    const x = formatNumber(goal.x), y = formatNumber(goal.y);
    const angle = radians => formatAngle(toDegrees(radians));
    const plainAtan = Math.atan(goal.y / goal.x);
    const wristNote = orientationOn ? `<p class="smallLabel">φ is set, so the triangle goes to the wrist (start of link 3) instead of the target.</p>` : "";

    let result = "";
    if (reachable) {
        result = `
            <div class="analysisEquation">
                θ<sub>2</sub> = ${elbowUp ? "−" : "+"}acos(${cosTheta2.toFixed(3)}) = ${angle(theta2)}<br>
                &nbsp;&nbsp;&nbsp;(${elbowUp ? "−" : "+"} because elbow ${elbowUp ? "up" : "down"}, the other sign is the ghost)
            </div>
            <p class="smallLabel">3. Shoulder: angle to the target, minus what the bent elbow adds</p>
            <div class="analysisEquation">
                θ<sub>1</sub> = atan2(y, x) − atan2(L<sub>2</sub> sin θ<sub>2</sub>, L<sub>1</sub> + L<sub>2</sub> cos θ<sub>2</sub>)<br>
                &nbsp;&nbsp;&nbsp;= ${angle(targetAngle)} − (${angle(elbowOffset)})<br>
                &nbsp;&nbsp;&nbsp;= ${angle(wrapAngle(theta1))}
            </div>
        `;
    } else {
        result = `<p class="smallLabel">cos can't be ${cosTheta2.toFixed(2)}, it only goes from −1 to 1. That's the math saying the target is out of reach, there is no triangle.</p>`;
    }


    return `
        ${wristNote}
        <p class="smallLabel">1. Distance from the base to the target</p>
        <div class="analysisEquation">d² = x² + y² = (${x})² + (${y})² = ${(distance ** 2).toFixed(2)}</div>

        <p class="smallLabel">2. Elbow: law of cosines, all 3 sides are known</p>
        <div class="analysisEquation">
            cos θ<sub>2</sub> = (d² − L<sub>1</sub>² − L<sub>2</sub>²) / (2 L<sub>1</sub> L<sub>2</sub>)<br>
            &nbsp;&nbsp;&nbsp;= (${(distance ** 2).toFixed(2)} − ${(L1 ** 2).toFixed(2)} − ${(L2 ** 2).toFixed(2)}) / ${(2 * L1 * L2).toFixed(2)}<br>
            &nbsp;&nbsp;&nbsp;= ${cosTheta2.toFixed(3)}
        </div>
        ${result}

        <div class="callout">
            <b>atan vs atan2:</b> atan(y/x) divides first, so it can't tell (−1, −1) from (1, 1). atan2(y, x) looks at both signs and finds the right quadrant.<br>
            Right now atan gives ${angle(isNaN(plainAtan) ? 0 : plainAtan)} and atan2 gives ${angle(targetAngle)}${goal.x < 0 ? ", atan points the arm exactly the wrong way." : ", the same since x is positive. Drag the target to the left side."}
        </div>
    `;
}




// JACOBIAN
// Manipulability ellipse: every joint turning at a combined speed of 1, how fast can the end go in each direction
// the square roots of J Jᵀ's eigenvalues are the 2 radii
function getManipulability(joints) {
    const JJT = getJJT(getJacobian(joints));
    const { values, vectors } = getSymmetricEigen(JJT);
    const radii = values.map(value => Math.sqrt(Math.max(0, value)));

    return {
        JJT, radii, vectors,
        determinant: JJT[0][0] * JJT[1][1] - JJT[0][1] ** 2,
        ratio: radii[0] > 0 ? radii[1] / radii[0] : 0
    };
}

function drawJacobian() {
    const joints = getSolverJoints();
    const end = getSolverPoints(joints).at(-1);
    const { radii, vectors } = getManipulability(joints);
    const { x, y } = worldToScreen(end);
    const scale = VECTOR_SCALE * 100 * zoom;

    c.beginPath();
    c.ellipse(x, y, radii[0] * scale, radii[1] * scale, -Math.atan2(vectors[0][1], vectors[0][0]), 0, Math.PI * 2);
    c.fillStyle = "rgba(37, 125, 224, 0.15)";
    c.fill();
    c.lineWidth = 2;
    c.strokeStyle = "rgb(37, 125, 224)";
    c.stroke();

    getJacobian(joints).forEach((column, i) => {
        if (!joints[i].canMove) {
            return
        }
        drawArrow(end, { x: end.x + column[0] * VECTOR_SCALE, y: end.y + column[1] * VECTOR_SCALE }, jointColorsInOrder[i]);
    });
}

function getJacobianHTML() {
    const joints = getSolverJoints();
    const jacobian = getJacobian(joints);
    const { JJT, determinant, radii, ratio } = getManipulability(joints);
    const rows = [0, 1].map(row => jacobian.map(column => column[row]));
    const colorDots = joints.map((joint, i) => `<span class="dot smallDot" style="background-color: ${jointColorsInOrder[i]};"></span>θ<sub>${i + 1}</sub>`).join(" &nbsp;");

    let singularText = "The ellipse has some width, so the end can move in every direction.";
    if (ratio < NEAR_SINGULAR_RATIO) {
        singularText = "The ellipse is (almost) a line: no joint can move the end along the thin direction. This is a singularity.";
    }

    return `
        <p class="smallLabel">J: one column per joint, which way the end moves if only that joint turns (the arrows, drawn at ${VECTOR_SCALE * 100}% size)</p>
        <p class="smallLabel">${colorDots}</p>
        ${matrixHTML(rows)}
        <p class="smallLabel">J Jᵀ, its eigenvalues give the ellipse</p>
        ${matrixHTML(JJT)}
        <div class="analysisEquation">
            det(J Jᵀ) = ${determinant.toFixed(3)}<br>
            manipulability = √det = ${Math.sqrt(Math.max(0, determinant)).toFixed(3)}<br>
            ellipse radii = ${radii[0].toFixed(2)}, ${radii[1].toFixed(2)}
        </div>
        <p class="smallLabel">${singularText}</p>
    `;
}




// SOLVER, ONE STEP
// Once it's solved every step is 0, which teaches nothing. So then it goes back to the first step of the last solve
function getStepPose() {
    const joints = getSolverJoints();
    const target = getTarget();
    const error = getErrorSize(getSolverError(joints, target));

    if (error > getSolverSettings().tolerance + 0.0005) {
        return { joints, title: "The next step" };
    }
    if (lastRun && lastRun.problem == getProblemKey() && lastRun.history.length > 1) {
        return { joints: getJointsAt(lastRun.history[0]), title: "Solved! This was the first step" };
    }
    return { joints, title: "Already there, so the next step does nothing" };
}

function drawSolverStep() {
    const method = document.getElementById("solverMethod").value;
    const { joints } = getStepPose();
    const target = getTarget();

    if (method == "ccd") {
        drawCCDStep(joints, target);
    } else if (method == "fabrik") {
        const { arm, goal } = splitWrist(joints, target);
        const { backward, forward } = getFabrikPasses(arm, goal);

        drawPath(getSolverPoints(arm), "rgba(0, 0, 0, 0.3)", 2);
        [[backward, "rgb(244, 114, 48)"], [forward, "rgb(37, 125, 224)"]].forEach(([points, color]) => {
            drawPath(points, color, 3, [7, 5]);
            points.forEach(point => drawDot(point, 5, color));
        });
    } else if (method == "analytical") {
        drawTriangle();
    } else {
        drawJacobian();
    }
}

// The joint picked in the dropdown: a line to the end, a line to the target, and the angle between them is how much it turns
function drawCCDStep(joints, target) {
    const record = [];
    solveCCD(copyJoints(joints), target, record);

    const step = record[parseInt(document.getElementById("jointAnalysisSelect").value)];
    if (!step) {
        return
    }

    const { points, pivot, end, goal, endAngle, turn } = step;
    const center = worldToScreen(pivot);
    const color = jointColorsInOrder[parseInt(document.getElementById("jointAnalysisSelect").value)];

    drawPath(points, "rgba(0, 0, 0, 0.3)", 2);

    c.beginPath();
    c.moveTo(center.x, center.y);
    c.arc(center.x, center.y, 80 * zoom, -endAngle, -endAngle - turn, turn > 0);
    c.closePath();
    c.globalAlpha = 0.4;
    c.fillStyle = color;
    c.fill();
    c.globalAlpha = 1;

    drawPath([pivot, end], "rgb(17, 17, 17)", 2);
    drawPath([pivot, goal], "rgb(215, 45, 45)", 2, [6, 5]);
    drawDot(end, 5, "rgb(17, 17, 17)");
}

function getSolverStepHTML() {
    const method = document.getElementById("solverMethod").value;
    if (method == "analytical") {
        return `<p class="smallLabel">Analytical has no steps, it's one formula:</p>` + getTriangleHTML();
    }

    const { joints, title } = getStepPose();
    const target = getTarget();
    const settings = getSolverSettings();
    const heading = `<p class="smallLabel"><b>${title}</b> (${solverNames[method]})</p>`;

    if (method == "ccd") {
        return heading + getCCDStepHTML(joints, target);
    }
    if (method == "fabrik") {
        return heading + getFabrikStepHTML(joints, target);
    }


    // The 3 jacobian solvers only differ in what goes between Jᵀ and e
    const errorVector = getErrorVector(getSolverError(joints, target), target);
    const jacobian = getJacobian(joints, target.phi !== null);
    const JJT = getJJT(jacobian);
    const column = vector => matrixHTML(vector.map(value => [value]));
    const rows = errorVector.map((value, row) => jacobian.map(jacobianColumn => jacobianColumn[row]));

    let formula, middle, vector;
    if (method == "transpose") {
        const alpha = getTransposeAlpha(jacobian, errorVector) * settings.stepSize;
        formula = "Δθ = α Jᵀ e";
        middle = `<div class="analysisEquation">α = ${settings.stepSize} · (e · JJᵀe) / |JJᵀe|² = ${alpha.toFixed(3)}</div>`;
        vector = errorVector.map(value => value * alpha);
    } else if (method == "pseudoinverse") {
        formula = "Δθ = Jᵀ (J Jᵀ)⁻¹ e";
        vector = solveSymmetric(JJT, errorVector);
        middle = `<p class="smallLabel">J Jᵀ</p>${matrixHTML(JJT)}<p class="smallLabel">(J Jᵀ)⁻¹ e, huge when J Jᵀ is almost 0</p>${column(vector)}`;
    } else {
        const damped = getDampedJJT(jacobian, settings.damping);
        formula = "Δθ = Jᵀ (J Jᵀ + λ²I)⁻¹ e";
        vector = solveSymmetric(damped, errorVector);
        middle = `<p class="smallLabel">J Jᵀ + λ²I with λ = ${settings.damping}</p>${matrixHTML(damped)}<p class="smallLabel">(J Jᵀ + λ²I)⁻¹ e</p>${column(vector)}`;
    }

    return `
        ${heading}
        <div class="analysisEquation">${formula}</div>
        <p class="smallLabel">e = target − end effector${target.phi !== null ? " (3rd row is φ in radians)" : ""}</p>
        ${column(errorVector)}
        <p class="smallLabel">J</p>
        ${matrixHTML(rows)}
        ${middle}
        ${getTurnsHTML(getJacobianTransposeTurns(jacobian, vector))}
    `;
}

function getTurnsHTML(turns) {
    const lines = turns.map((turn, i) => `Δθ<sub>${i + 1}</sub> = ${turn === undefined ? "locked" : formatAngle(toDegrees(turn))}`);
    return `<div class="analysisEquation">${lines.join("<br>")}</div>`
}

function getCCDStepHTML(joints, target) {
    const record = [];
    solveCCD(copyJoints(joints), target, record);

    // Last joint goes first, that's the order CCD really does it in
    const lines = [];
    for (let i = joints.length - 1; i >= 0; i--) {
        if (record[i]) {
            const { endAngle, turn } = record[i];
            lines.push(`Δθ<sub>${i + 1}</sub> = ${formatAngle(toDegrees(wrapAngle(endAngle + turn)))} − (${formatAngle(toDegrees(endAngle))}) = ${formatAngle(toDegrees(turn))}`);
        } else {
            lines.push(`Δθ<sub>${i + 1}</sub>: ${joints[i].canMove ? "turns to φ at the end" : "locked"}`);
        }
    }

    return `
        <div class="analysisEquation">Δθ<sub>i</sub> = atan2(target − pᵢ) − atan2(end − pᵢ)</div>
        <p class="smallLabel">Pick a joint above to see it on the canvas: solid line to the end, dashed line to the target, the shaded angle is the turn. From the last joint to the first:</p>
        <div class="analysisEquation">${lines.join("<br>")}</div>
    `;
}

function getFabrikStepHTML(joints, target) {
    const { arm, goal } = splitWrist(joints, target);
    const { backward, forward } = getFabrikPasses(arm, goal);
    const list = points => points.map((point, i) => `p<sub>${i}</sub> = (${formatNumber(point.x)}, ${formatNumber(point.y)})`).join("<br>");

    return `
        <div class="analysisEquation">pᵢ = pᵢ₊₁ + Lᵢ · (pᵢ − pᵢ₊₁) / |pᵢ − pᵢ₊₁|</div>
        <p class="smallLabel"><span class="dot smallDot" style="background-color: rgb(244, 114, 48);"></span>Backward: put the end on the target, drag the rest along. The base ends up in the wrong place.</p>
        <div class="analysisEquation">${list(backward)}</div>
        <p class="smallLabel"><span class="dot smallDot" style="background-color: rgb(37, 125, 224);"></span>Forward: put the base back, drag the rest along again.</p>
        <div class="analysisEquation">${list(forward)}</div>
    `;
}




// SMALL CANVASES
// Same dpr trick as the big canvas, gives back a context that works in css pixels
function prepareSmallCanvas(id) {
    const small = document.getElementById(id);
    const dpr = window.devicePixelRatio || 1;
    const width = small.clientWidth, height = small.clientHeight;

    small.width = Math.round(width * dpr);
    small.height = Math.round(height * dpr);

    const context = small.getContext("2d");
    context.setTransform(dpr, 0, 0, dpr, 0, 0);
    context.clearRect(0, 0, width, height);
    context.font = "10px 'Source Code Pro', monospace";
    return { context, width, height };
}




// Error after every iteration, log scale since every solver ends up tiny
// shows the race if there is one, otherwise the last solve
const chartMargin = { left: 46, right: 10, top: 8, bottom: 18 };

function getChartRuns() {
    if (raceResults) {
        // a formula has no iterations, so it's only in the table
        return Object.entries(raceResults.runs).filter(([method]) => method != "analytical");
    }
    if (lastRun && lastRun.method != "analytical" && lastRun.errors.length > 1) {
        return [[lastRun.method, lastRun]];
    }
    return [];
}

function getChartIterations(runs) {
    return Math.max(5, ...runs.map(([method, run]) => run.errors.length - 1));
}

function drawErrorChart() {
    const runs = getChartRuns();
    document.getElementById("errorChartBox").style.display = runs.length > 0 ? "" : "none";
    if (runs.length == 0) {
        return
    }

    const { context, width, height } = prepareSmallCanvas("errorChart");
    const { left, right, top, bottom } = chartMargin;
    const allErrors = runs.flatMap(([method, run]) => run.errors);
    const highest = Math.ceil(Math.log10(Math.max(...allErrors, 0.01)));
    const lowest = -4;
    const iterations = getChartIterations(runs);

    const getX = iteration => left + iteration / iterations * (width - left - right);
    const getY = error => {
        const power = clamp(Math.log10(Math.max(error, 1e-12)), lowest, highest);
        return top + (highest - power) / (highest - lowest) * (height - top - bottom);
    };


    // Grid, one line per power of 10
    context.lineWidth = 1;
    context.fillStyle = "rgb(105, 105, 110)";
    context.textAlign = "right";
    for (let power = lowest; power <= highest; power++) {
        const y = getY(10 ** power);
        context.strokeStyle = "rgb(228, 228, 228)";
        context.beginPath();
        context.moveTo(left, y);
        context.lineTo(width - right, y);
        context.stroke();
        context.fillText(power >= 0 ? 10 ** power : (10 ** power).toFixed(-power), left - 4, y + 3);
    }
    context.fillText(iterations, width - right, height - 5);
    context.textAlign = "left";
    context.fillText("0", left, height - 5);
    context.textAlign = "center";
    context.fillText("iteration", (left + width - right) / 2, height - 5);


    // Tolerance, below this line counts as solved
    const toleranceY = getY(getSolverSettings().tolerance);
    context.setLineDash([4, 4]);
    context.strokeStyle = "rgb(105, 105, 110)";
    context.beginPath();
    context.moveTo(left, toleranceY);
    context.lineTo(width - right, toleranceY);
    context.stroke();
    context.setLineDash([]);

    runs.forEach(([method, run]) => {
        context.strokeStyle = solverColors[method];
        context.lineWidth = 2;
        context.lineJoin = "round";
        context.beginPath();
        run.errors.forEach((error, i) => context.lineTo(getX(i), getY(error)));
        context.stroke();
    });
}

// Hovering the chart reads out the exact errors at that iteration
function getChartTip(offsetX, width) {
    const runs = getChartRuns();
    if (runs.length == 0) {
        return ""
    }
    const { left, right } = chartMargin;
    const iterations = getChartIterations(runs);
    const iteration = Math.round(clamp((offsetX - left) / (width - left - right), 0, 1) * iterations);

    const lines = runs.map(([method, run]) => {
        const error = run.errors[Math.min(iteration, run.errors.length - 1)];
        const done = iteration > run.errors.length - 1 ? " (stopped)" : "";
        return `${solverNames[method]}: ${error.toFixed(4)}${done}`;
    });
    return `Iteration ${iteration}\n${lines.join("\n")}`;
}




// CONFIGURATION SPACE
// Every pose of a 2 link arm is one point (θ1, θ2) on this plot
// poses with the right x make one curve and poses with the right y another, IK is finding where they cross
function drawConfigSpace() {
    const note = document.getElementById("configSpaceNote");
    const works = jointsNow == 2 && !jointTypes.includes("prismatic");
    document.getElementById("configSpaceBox").style.display = works ? "" : "none";
    note.style.display = works ? "none" : "";
    if (!works) {
        return
    }

    const { context, width, height } = prepareSmallCanvas("configSpace");
    const margin = 26;
    const size = Math.min(width, height) - margin - 6;
    const joints = getSolverJoints();
    const target = getTarget();
    const [L1, L2] = joints.map(joint => joint.length);

    const getX = theta => margin + (theta + Math.PI) / (2 * Math.PI) * size;
    const getY = theta => 6 + (Math.PI - theta) / (2 * Math.PI) * size;

    function drawConfigDot(theta1, theta2, radius, color, filled = true) {
        context.beginPath();
        context.arc(getX(wrapAngle(theta1)), getY(wrapAngle(theta2)), radius, 0, Math.PI * 2);
        context.fillStyle = filled ? color : "white";
        context.fill();
        context.lineWidth = 2;
        context.strokeStyle = filled ? "white" : color;
        context.stroke();
    }

    // Going past 180 comes back in at -180, so lift the pen there instead of drawing across the whole plot
    function drawConfigLine(poses, color, lineWidth) {
        context.beginPath();
        let last = null;
        poses.forEach(pose => {
            if (!pose) {
                last = null;
                return
            }
            const point = pose.map(wrapAngle);
            const jumped = !last || Math.abs(point[0] - last[0]) > Math.PI || Math.abs(point[1] - last[1]) > Math.PI;
            if (jumped) {
                context.moveTo(getX(point[0]), getY(point[1]));
            } else {
                context.lineTo(getX(point[0]), getY(point[1]));
            }
            last = point;
        });
        context.lineWidth = lineWidth;
        context.strokeStyle = color;
        context.stroke();
    }


    // Background, with the part inside the joint limits in white
    context.fillStyle = "rgb(225, 225, 225)";
    context.fillRect(margin, 6, size, size);
    context.fillStyle = "white";
    context.fillRect(getX(joints[0].min), getY(joints[1].max), getX(joints[0].max) - getX(joints[0].min), getY(joints[1].min) - getY(joints[1].max));

    context.strokeStyle = "rgb(218, 218, 218)";
    context.lineWidth = 1;
    context.beginPath();
    context.moveTo(getX(0), 6);
    context.lineTo(getX(0), 6 + size);
    context.moveTo(margin, getY(0));
    context.lineTo(margin + size, getY(0));
    context.stroke();

    context.fillStyle = "rgb(105, 105, 110)";
    context.textAlign = "center";
    [-180, 0, 180].forEach(degrees => {
        const label = useRadians ? ["−π", "0", "π"][degrees / 180 + 1] : degrees;
        context.fillText(label, clamp(getX(toRadians(degrees)), margin + 8, margin + size - 8), size + 18);
    });
    context.textAlign = "right";
    [-180, 0, 180].forEach(degrees => {
        const label = useRadians ? ["−π", "0", "π"][degrees / 180 + 1] : degrees;
        context.fillText(label, margin - 3, clamp(getY(toRadians(degrees)) + 3, 14, size + 4));
    });


    // Right x: L1 cos θ1 + L2 cos(θ1 + θ2) = x, solved for θ2. Same with sin for y. Both have 2 branches
    context.save();
    context.beginPath();
    context.rect(margin, 6, size, size);
    context.clip();
    const getCos = theta1 => (target.x - L1 * Math.cos(theta1)) / L2;
    const getSin = theta1 => (target.y - L1 * Math.sin(theta1)) / L2;
    const curveStep = 2 * Math.PI / 720;

    // Past -1 to 1 there's no answer. The first point outside still counts as the edge, that's where the 2 branches meet
    function getCurvePoint(theta1, getValue, getTheta2) {
        const isEdge = [-1, 1].some(side => Math.abs(getValue(theta1 + side * curveStep)) <= 1);
        if (Math.abs(getValue(theta1)) > 1 && !isEdge) {
            return null
        }
        return [theta1, getTheta2(clamp(getValue(theta1), -1, 1)) - theta1];
    }

    [1, -1].forEach(branch => {
        const rightX = [], rightY = [];

        for (let step = 0; step <= 720; step++) {
            const theta1 = -Math.PI + step * curveStep;
            rightX.push(getCurvePoint(theta1, getCos, cos => branch * Math.acos(cos)));
            rightY.push(getCurvePoint(theta1, getSin, sin => branch == 1 ? Math.asin(sin) : Math.PI - Math.asin(sin)));
        }
        drawConfigLine(rightX, "rgba(200, 20, 20, 0.55)", 1.5);
        drawConfigLine(rightY, "rgba(0, 130, 40, 0.55)", 1.5);
    });

    if (lastRun && lastRun.problem == getProblemKey()) {
        drawConfigLine(lastRun.history, "rgb(37, 125, 224)", 2);
    }
    context.restore();


    // The 2 elbows, where the curves cross. Hollow if a joint limit is in the way
    [true, false].forEach(up => {
        const { theta1, theta2, cosTheta2 } = getAnalyticalAngles(L1, L2, target, up);
        if (Math.abs(cosTheta2) > 1) {
            return
        }
        const allowed = [theta1, theta2].every((theta, i) => wrapAngle(theta) >= joints[i].min - 1e-6 && wrapAngle(theta) <= joints[i].max + 1e-6);
        drawConfigDot(theta1, theta2, 6, "rgb(215, 45, 45)", allowed);
    });
    drawConfigDot(joints[0].theta, joints[1].theta, 4, "rgb(17, 17, 17)");
}
