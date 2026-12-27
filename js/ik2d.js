// We will approach IK as, we convert IK results into FK joint data, then pass it in the same way.
// solver writes each solved angle into numberInputJointTheta{i}, then draw()s in shared2d.js draws

// The solvers themselves are in solvers2d.js, everything drawn on top of the robot + the analysis panels are in ikviews2d.js




// Getting data and params must come from this file, since the parameters are going to be unique.
let lockedJoints = [];
let exactThetas = []; // solved angles in degrees without rounding, the boxes only show 1 decimal
let orientationOn = false, elbowUp = true; // same idea as relative/bounded in shared2d.js
let runMode = "live"; // "live", "step" or "easing"

let reachableStatus = "";
let outerRadius = 0;
let innerRadius = 0;
let canReachTarget = false;

let lastRun = null; // what the last solve did: { key, problem, method, history, errors, iterations }
let easeFrame = null; // requestAnimationFrame id while the arm is easing
let grabbedThing = ""; // "target" or "ghost" while the pointer is down on one


const TARGET_GRAB_RADIUS_PX = 14; // how close (in screen pixels) the pointer has to be to grab the target, a bit bigger than the dot so it's easy to hit
const RESET_BEND_DEGREES = 10; // reset bends every joint a little, a fully straight arm is a singularity and the jacobian solvers get stuck
const EASE_TIME_MS = 700;




function addJointToList(jointListContainer, isGripper) {
    if (jointsNow == 0) {
        document.getElementById("emptyJointListElement").remove();
    }


    // theta is read only because ik solves for it
    const jointIndex = jointsNow;
    const jointNumber = jointIndex + 1;

    const jointItem = `
        <div class="joint">
            <p class="jointName"><span class="dot" style="background-color: ${jointColorsInOrder[jointIndex]};"></span>Joint ${jointNumber}</p>

            <!-- grid-column: 2 on every row keeps them all right of the joint name -->
            <div style="grid-column: 2; display: flex; gap: 6px;">
                <span class="jointPrismaticOrRotational" style="flex: 1;">
                    <button id="selectRotationalJointForJoint${jointIndex}">Rotational</button>
                    <button id="selectPrismaticJointForJoint${jointIndex}">Prismatic</button>
                </span>
                <button id="lockButtonForJoint${jointIndex}" style="width: 28px; height: auto; padding: 0px;" title="Lock this joint so the solver leaves it alone" aria-pressed="false">
                    <img src="assets/lockIcon.svg" id="lockIconForJoint${jointIndex}" style="width: 14px; height: 14px; opacity: 0.35;" alt="">

                </button>
            </div>




            <label class="jointParameter" style="grid-column: 2;">
                <span class="jointParameterLabels">L<sub>${jointNumber}</sub></span>
                <input type="range" min="0.2" max="5" step="0.1" value="2" id="sliderInputJointLength${jointIndex}">
                <span class="numberInput"><input type="number" class="num" value="2.0" step="0.1" id="numberInputJointLength${jointIndex}"></span>
            </label>



            <div class="jointParameter" id="angleLimitParameterForJoint${jointIndex}" style="grid-column: 2; grid-template-columns: 30px 1fr 14px 1fr;">
                <span class="jointParameterLabels">Lim</span>
                <span class="numberInput thetaInput"><input type="number" class="num" value="-180" step="1" id="numberInputJointMinAngle${jointIndex}"><span class="unit" aria-hidden="true">°</span></span>
                <span style="font-size: 11px; color: var(--fadedText); text-align: center;">to</span>
                <span class="numberInput thetaInput"><input type="number" class="num" value="180" step="1" id="numberInputJointMaxAngle${jointIndex}"><span class="unit" aria-hidden="true">°</span></span>
            </div>



            <!-- Solved angle: moves by itself, can't be dragged or typed in -->
            <label class="jointParameter" id="solvedThetaParameterForJoint${jointIndex}" style="grid-column: 2;">
                <span class="jointParameterLabels">θ<sub>${jointNumber}</sub></span>
                <input type="range" min="-180" max="180" step="0.1" value="0" id="sliderInputJointTheta${jointIndex}" disabled style="pointer-events: none; opacity: 0.6;">
                <span class="numberInput thetaInput"><input type="number" class="num" value="0" step="0.1" id="numberInputJointTheta${jointIndex}" readonly tabindex="-1" style="background-color: var(--hover); pointer-events: none;"><span class="unit" aria-hidden="true">°</span></span>
            </label>
        </div>



    `;

    



    jointListContainer.insertAdjacentHTML('beforeend', jointItem);

    // Limit row only shows up for prismatic joints, same for fk
    const limitItem = `
        <label class="jointParameter" id="limitParameterForJoint${jointIndex}" style="grid-column: 2; display: none;">
            <span class="jointParameterLabels">Lim</span>
            <input type="range" min="0.2" max="5" step="0.1" value="5" id="sliderInputJointLimit${jointIndex}">
            <span class="numberInput"><input type="number" class="num" value="5.0" step="0.1" id="numberInputJointLimit${jointIndex}"></span>
        </label>
    `;

    const angleLimitParameter = document.getElementById(`angleLimitParameterForJoint${jointIndex}`);
    angleLimitParameter.insertAdjacentHTML('afterend', limitItem);

    jointTypes[jointIndex] = "rotational";
    lockedJoints[jointIndex] = false;
    document.getElementById(`selectRotationalJointForJoint${jointIndex}`).classList.add("chosen");
    document.getElementById("jointAnalysisSelect").insertAdjacentHTML("beforeend", `<option value=${jointIndex}>Joint ${jointNumber}</option>`);
}








// switches a joint between rotational and prismatic
// rotational shows angle limits + the solved theta, prismatic swaps both for the limit row since it can't rotate
function setJointType(jointIndex, type) {
    jointTypes[jointIndex] = type;
    const angleLimitParameter = document.getElementById(`angleLimitParameterForJoint${jointIndex}`);
    const solvedThetaParameter = document.getElementById(`solvedThetaParameterForJoint${jointIndex}`);
    const limitParameter = document.getElementById(`limitParameterForJoint${jointIndex}`);

    const rotationalButton = document.getElementById(`selectRotationalJointForJoint${jointIndex}`);
    const prismaticButton = document.getElementById(`selectPrismaticJointForJoint${jointIndex}`);


    if (type == "prismatic") {
        angleLimitParameter.style.display = "none";
        solvedThetaParameter.style.display = "none";
        limitParameter.style.display = "";
        prismaticButton.classList.add("chosen");
        rotationalButton.classList.remove("chosen");
    } else {
        limitParameter.style.display = "none";
        angleLimitParameter.style.display = "";
        solvedThetaParameter.style.display = "";
        rotationalButton.classList.add("chosen");
        prismaticButton.classList.remove("chosen");
    }

    updateReachStatus();
}







function toggleJointLock(jointIndex) {
    lockedJoints[jointIndex] = !lockedJoints[jointIndex];
    const lockButton = document.getElementById(`lockButtonForJoint${jointIndex}`);
    const lockIcon = document.getElementById(`lockIconForJoint${jointIndex}`);

    // Faded when unlocked, full black with a dark border when locked
    if (lockedJoints[jointIndex]) {
        lockButton.classList.add("chosen");
        lockButton.style.borderColor = "var(--text)";
        lockIcon.style.opacity = 1;
    } else {
        lockButton.classList.remove("chosen");
        lockButton.style.borderColor = "";
        lockIcon.style.opacity = 0.35;
    }

    lockButton.setAttribute("aria-pressed", lockedJoints[jointIndex]);
    updateReachStatus();
}










// Everything that describes the problem right now, used to tell if a new solve is actually new
function getTarget() {
    const phi = parseFloat(document.getElementById("targetPhi").value) || 0;

    return {
        x: parseFloat(document.getElementById("targetX").value) || 0, // an emptied box counts as 0
        y: parseFloat(document.getElementById("targetY").value) || 0,
        phi: orientationOn ? wrapAngle(toRadians(phi)) : null
    };
}

function getProblemKey() {
    // current angles aren't part of the problem, except for locked joints since those can't change
    const joints = getSolverJoints().map(joint => [joint.length, joint.min, joint.max, joint.canMove, joint.canMove || joint.theta]);
    return JSON.stringify([getTarget(), joints]);
}




// Solver settings, read by id every time like FK does with its joints
function getSolverSettings() {
    function read(id, fallback, min, max) {
        const value = parseFloat(document.getElementById(id).value);
        return isNaN(value) ? fallback : clamp(value, min, max);
    }

    return {
        maxIterations: Math.round(read("maxIterations", DEFAULT_SOLVER_SETTINGS.maxIterations, 1, 1000)),
        tolerance: read("tolerance", DEFAULT_SOLVER_SETTINGS.tolerance, 0.000001, 1),
        damping: read("damping", DEFAULT_SOLVER_SETTINGS.damping, 0, 100),
        stepSize: read("stepSize", DEFAULT_SOLVER_SETTINGS.stepSize, 0.01, 2),
        elbowUp
    };
}




// Runs every time the arm, the target or a setting changes
// the arm can reach anything in a ring: outer radius is every link stretched out, inner radius is the hole left when the longest link can't be folded back far enough by the others
function updateReachStatus() {
    if (buildingArm) {
        return
    }
    cancelEase();

    const lengths = getSolverJoints().map(joint => joint.length);
    outerRadius = lengths.reduce((total, length) => total + length, 0); // Reaching out
    innerRadius = Math.max(0, 2 * Math.max(0, ...lengths) - outerRadius); // Reaching in


    // Live mode solves every time something changes
    // before the status, so a target the arm is already touching never says out of reach
    if (runMode == "live") {
        solveIK();
    }

    quizRevealed = false; // new problem, new guess
    showReachStatus();

    document.getElementById("fkCheckReadout").textContent = ""; // only true for the pose it was pressed on
    resetSelfMotion();
    draw();
}




// Reach status line under the target
function showReachStatus() {
    // target from base dist
    const target = getTarget();
    const targetDistance = Math.hypot(target.x, target.y);
    const alreadyThere = jointsNow > 0 && getErrorSize(getSolverError(getSolverJoints(), target)) < 0.01;


    // Within 0.05 of either radius counts as the edge, that's where the arm is fully stretched or folded (singularities)
    let reachColor = "rgb(30, 160, 45)";
    let textgiven = "Reachable";
    reachableStatus = 2; // index into jointColorsInOrder for the donut: 2 green, 0 red, 3 yellow

    if (jointsNow == 0) {
        reachColor = "rgb(215, 45, 45)";
        textgiven = "Add a joint to start";
        reachableStatus = "";
    } else if (!alreadyThere && (targetDistance > outerRadius || targetDistance < innerRadius)) {
        reachColor = "rgb(215, 45, 45)";
        textgiven = "Out of reach";
        reachableStatus = 0;
    } else if (Math.abs(targetDistance - outerRadius) < 0.05
               || (innerRadius > 0 && Math.abs(targetDistance - innerRadius) < 0.05)) {
        reachColor = "rgb(210, 150, 0)";
        textgiven = "Right on the edge";
        reachableStatus = 3;
    } else if (!alreadyThere && !isInsideLimitedArea(target)) {
        reachColor = "rgb(215, 45, 45)";
        textgiven = "Blocked by limits";
        reachableStatus = 0;
    } else if (!alreadyThere && !isWristReachable(target)) {
        reachColor = "rgb(210, 150, 0)";
        textgiven = "Not at that φ";
        reachableStatus = 3;
    }


    canReachTarget = jointsNow > 0 && textgiven != "Out of reach" && textgiven != "Blocked by limits" && textgiven != "Not at that φ";
    if (isAnswerHidden() && jointsNow > 0) {
        reachColor = "rgb(105, 105, 110)";
        textgiven = "Reachable? Your guess";
        reachableStatus = ""; // hides the ring too
    }

    document.getElementById("reachStatus").style.setProperty("--reachColor", reachColor);
    document.getElementById("reachStatusText").textContent = textgiven;
    document.getElementById("reachRange").textContent = `${innerRadius.toFixed(2)} ≤ r ≤ ${outerRadius.toFixed(2)}`;
}




// With an orientation the wrist (start of the last link) has a fixed spot, so the rest of the arm has to reach that instead
function isWristReachable(target) {
    const { arm, goal, last } = splitWrist(getSolverJoints(), target);
    if (!last) {
        return true
    }

    const lengths = arm.map(joint => joint.length);
    const outer = lengths.reduce((total, length) => total + length, 0);
    const inner = Math.max(0, 2 * Math.max(...lengths) - outer);
    const distance = Math.hypot(goal.x, goal.y);

    return distance <= outer + 0.001 && distance >= inner - 0.001;
}




// Shows only the settings that do something for the chosen solver
// iterative methods all share the numeric settings, damping only means something for damped least squares
function updateSolverOptions() {
    const method = document.getElementById("solverMethod").value;

    function show(id, visible) {
        document.getElementById(id).style.display = visible ? "" : "none";
    }

    show("analyticalOptions", method == "analytical");
    show("iterativeOptions", method != "analytical");
    show("dampingRow", method == "dls");
    show("stepSizeRow", method == "transpose");
    document.getElementById("stepButton").disabled = method == "analytical";

    updateMethodNotes(method);
}




window.addEventListener("DOMContentLoaded", () => {
    const jointList = document.getElementById("jointList");

    // Syncing code, same idea as the one in fk2d.js
    jointList.addEventListener("input", (event) => {
        if (event.target.type !== "range") return;
        const box = event.target.closest(".jointParameter").querySelector("input[type=number]");
        box.value = event.target.value;
        updateReachStatus();
    });

    jointList.addEventListener("change", (event) => {
        const box = event.target;
        if (box.type !== "number") return;


        if (box.id.startsWith("numberInputJointMinAngle") || box.id.startsWith("numberInputJointMaxAngle")) {
            box.value = Math.min(180, Math.max(-180, box.value)); // an emptied box becomes 0
            keepLimitsInOrder(box);
        }
        if (box.id.startsWith("numberInputJointLength") && bounded) {
            box.value = Math.min(5, Math.max(0, box.value));
        }
        if (box.id.startsWith("numberInputJointLimit")  && bounded) {
            box.value = Math.min(5, Math.max(0.2, box.value));
        }

        const slider = box.closest(".jointParameter").querySelector("input[type=range]");
        if (slider) {
            slider.value = box.value;
        }
        updateReachStatus();
    });


    jointList.addEventListener("click", (event) => {
        const button = event.target.closest("button");
        if (!button) {
            return;
        }

        if (button.id.startsWith("selectRotationalJointForJoint")) {
            setJointType(parseInt(button.id.replace("selectRotationalJointForJoint", "")), "rotational");
        }

        if (button.id.startsWith("selectPrismaticJointForJoint")) {
            setJointType(parseInt(button.id.replace("selectPrismaticJointForJoint", "")), "prismatic");
        }

        if (button.id.startsWith("lockButtonForJoint")) {
            toggleJointLock(parseInt(button.id.replace("lockButtonForJoint", "")));
        }
    });


    document.getElementById("addJoint").addEventListener("click", () => {
        addNextJoint();
        updateReachStatus();
    });
    document.getElementById("removeJoint").addEventListener("click", () => {
        removeLastJoint();
        updateReachStatus();
    });



    // Solver
    document.getElementById("solverMethod").addEventListener("change", () => {
        updateSolverOptions();
        updateReachStatus();
    });
    document.getElementById("iterativeOptions").addEventListener("change", updateReachStatus);

    document.getElementById("solveButton").addEventListener("click", () => {
        if (askPrediction()) {
            return // predict-then-reveal solves after the answer
        }
        solveIK();
        draw();
    });
    document.getElementById("stepButton").addEventListener("click", () => {
        cancelEase();
        solveIK(1);
        draw();
    });
    document.getElementById("resetButton").addEventListener("click", resetIK);
    document.getElementById("raceButton").addEventListener("click", raceSolvers);
    document.getElementById("showTrail").addEventListener("change", draw);
    document.getElementById("showReachable").addEventListener("change", draw);



    // Anything that changes the target can change whether it's reachable
    ["targetX", "targetY", "targetPhi"].forEach(id => document.getElementById(id).addEventListener("input", updateReachStatus));

    document.getElementById("presetSelect").addEventListener("change", event => applyPreset(event.target.value));
    document.getElementById("selfMotionSlider").addEventListener("input", moveSelfMotion);
    document.getElementById("checkWithFK").addEventListener("click", checkWithFK);
    document.getElementById("quizToggle").addEventListener("change", updateQuizMode);


    ["jointAnalysisSelect", "analysisTypeSelect"].forEach(id => document.getElementById(id)?.addEventListener("change", draw));
    // Collapsability
    document.addEventListener('click', e => e.target.closest('.sectionTitle')?.parentElement.classList.toggle('collapsed'));

    updateSolverOptions();
    restoreArm();
});




// The arm comes from wherever it was last (usually FK), so start with the target on its end effector
// otherwise live mode would move it away before you even see it
function restoreArm() {
    loadSavedArm();

    if (jointsNow > 0) {
        const end = getJointFrames().at(-1);
        document.getElementById("targetX").value = formatNumber(end.x);
        document.getElementById("targetY").value = formatNumber(end.y);
    }

    updateReachStatus();
}




function addNextJoint() {
    if (jointsNow == 6) {
        return
    }

    addJointToList(document.getElementById("jointList"));
    exactThetas[jointsNow] = 0;
    jointsNow++;
}

function removeLastJoint() {
    if (jointsNow == 0) {
        return
    }

    const jointList = document.getElementById("jointList");
    jointsNow--;
    jointTypes.length = jointsNow;
    lockedJoints.length = jointsNow;
    exactThetas.length = jointsNow;
    jointList.lastElementChild?.remove();

    const emptyJointListElementHTML = `
        <div class="joint" style="display: flex; align-items: center; justify-content: center; height: 50px;" id="emptyJointListElement">
            <p style="font-size: 12px; opacity: 0.5;">No joints here yet. Press "Add joint" to start the magic.</p>
        </div>
    `
    if (jointsNow == 0) {
        jointList.insertAdjacentHTML("beforeend", emptyJointListElementHTML)
    }

    document.getElementById("jointAnalysisSelect").lastElementChild?.remove();
}




// A min above the max would leave the joint nowhere to go, so push the other one along
function keepLimitsInOrder(box) {
    const jointIndex = parseInt(box.id.replace(/\D/g, ""));
    const minBox = document.getElementById(`numberInputJointMinAngle${jointIndex}`);
    const maxBox = document.getElementById(`numberInputJointMaxAngle${jointIndex}`);

    if (parseFloat(minBox.value) > parseFloat(maxBox.value)) {
        if (box == minBox) {
            maxBox.value = minBox.value;
        } else {
            minBox.value = maxBox.value;
        }
    }
}




// The boxes and sliders show 1 decimal, exactThetas keeps the rest so the arm really lands on the target
function setJointTheta(jointIndex, degrees) {
    exactThetas[jointIndex] = degrees;
    setJointInput(`JointTheta${jointIndex}`, roundTheta(degrees));
}

function roundTheta(degrees) {
    return (Math.round(degrees * 10) / 10 + 0).toFixed(1); // + 0 turns -0 into 0
}

function getJointTheta(jointIndex) {
    const shown = parseFloat(document.getElementById(`numberInputJointTheta${jointIndex}`).value) || 0;

    // the ground snap in draw() writes straight into the box, then the exact one is outdated
    if (parseFloat(roundTheta(exactThetas[jointIndex] ?? 0)) != shown) {
        return shown
    }
    return exactThetas[jointIndex] ?? 0;
}




function getData() {
    // Data format: [[Joint angle, joint length, limit] ... ] etc
    let allJointsData = [];

    for (let i = 0; i < jointsNow; i++) {
        allJointsData.push([
            getJointTheta(i),
            parseFloat(document.getElementById(`numberInputJointLength${i}`).value) || 0,
            document.getElementById(`numberInputJointLimit${i}`).value
        ])
    }

    return allJointsData;
}




// Dragging the target, the pointer events live in shared2d.js with the camera panning
// the faint ghost arm is the other elbow, clicking it switches to it
function canGrabAt(screenX, screenY) {
    return isPointerOnTarget(screenX, screenY) || isPointerOnGhost(screenX, screenY);
}

function isPointerOnTarget(screenX, screenY) {
    return getPointerDistance(screenX, screenY, getTarget()) < TARGET_GRAB_RADIUS_PX;
}

function isPointerOnGhost(screenX, screenY) {
    const ghost = getOtherElbow();
    if (!ghost) {
        return false
    }

    const pointer = screenToWorld(screenX, screenY);
    const points = getSolverPoints(ghost);
    return points.slice(1).some((point, i) => getDistanceToSegment(pointer, points[i], point) * 100 * zoom < 10);
}

function grabAt(screenX, screenY) {
    grabbedThing = "";

    if (isPointerOnTarget(screenX, screenY)) {
        grabbedThing = "target";
    } else if (isPointerOnGhost(screenX, screenY)) {
        grabbedThing = "ghost";
        elbowToggle(!elbowUp);
    }

    return grabbedThing != "";
}




// Puts the target under the pointer and writes it into the x/y boxes
// updateReachStatus does the rest, live mode solves in there on every move, then it draws
function dragTo(screenX, screenY) {
    if (grabbedThing != "target") {
        return
    }

    const pointer = screenToWorld(screenX, screenY);
    document.getElementById("targetX").value = pointer.x.toFixed(2);
    document.getElementById("targetY").value = pointer.y.toFixed(2);

    updateReachStatus();
}

function dropGrabbed() {
    // Easing waits until you let go, then the arm glides over (unless you're supposed to guess first)
    if (grabbedThing == "target" && runMode == "easing" && !document.getElementById("quizToggle").checked) {
        solveIK();
        draw();
    }
    grabbedThing = "";
}




// Toggling orientation on/off, elbow up/down and the run mode
// these are in the html with onclick, same as relativeToggle / boundedToggle in FK
function orientationToggle(t) {
    orientationOn = t;
    if (t) {
        document.getElementById("orientationOnOption").classList.add("chosen");
        document.getElementById("orientationOffOption").classList.remove("chosen");
        document.getElementById("targetPhiBox").classList.remove("disabledOption");
    } else {
        document.getElementById("orientationOffOption").classList.add("chosen");
        document.getElementById("orientationOnOption").classList.remove("chosen");
        document.getElementById("targetPhiBox").classList.add("disabledOption");
    }

    updateReachStatus();
}

function elbowToggle(t) {
    elbowUp = t;
    if (t) {
        document.getElementById("elbowUpOption").classList.add("chosen");
        document.getElementById("elbowDownOption").classList.remove("chosen");
    } else {
        document.getElementById("elbowDownOption").classList.add("chosen");
        document.getElementById("elbowUpOption").classList.remove("chosen");
    }

    // Flips the arm right away in every mode, there's nothing to step through
    updateReachStatus();
    if (runMode != "live" && !isAnswerHidden()) {
        solveIK();
        draw();
    }
}

function runModeSelectAndUnselect(mode) {
    runMode = mode;
    document.getElementById("runModeLiveOption").classList.remove("chosen");
    document.getElementById("runModeStepOption").classList.remove("chosen");
    document.getElementById("runModeEasingOption").classList.remove("chosen");
    if (mode == "live") {
        document.getElementById("runModeLiveOption").classList.add("chosen");

        // Live already shows the answer, so there's nothing left to guess
        document.getElementById("quizToggle").checked = false;
        updateQuizMode();
    } else if (mode == "step") {
        document.getElementById("runModeStepOption").classList.add("chosen");
    } else {
        document.getElementById("runModeEasingOption").classList.add("chosen");
    }

    updateReachStatus();
}




// IK SOLVER setup
function getSolverJoints() {
    // Data shape: [{ theta, length, min, max, canMove } etc... ]
    return getData().map(([theta, length], i) => {
        const prismatic = jointTypes[i] == "prismatic";

        // prismatic joints slide instead of rotate, so their angle stays 0 and the solvers can't turn them
        return {
            theta: prismatic ? 0 : toRadians(theta),
            length: length,
            min: toRadians(parseFloat(document.getElementById(`numberInputJointMinAngle${i}`).value) || 0),
            max: toRadians(parseFloat(document.getElementById(`numberInputJointMaxAngle${i}`).value) || 0),
            canMove: !prismatic && !lockedJoints[i]
        };
    });
}




// Runs the chosen solver and moves the arm to the answer
// live mode and the solve button use max iterations, step mode passes 1
function solveIK(iterationLimit) {
    if (jointsNow == 0) {
        return
    }
    cancelEase();

    const method = document.getElementById("solverMethod").value;
    const settings = getSolverSettings();
    const joints = getSolverJoints();
    const target = getTarget();
    const before = joints.map(joint => joint.theta);

    if (method == "analytical" && !canSolveAnalytical(joints, target)) {
        lastRun = null;
        document.getElementById("stepReadout").textContent = "";
        document.getElementById("solverReadout").textContent = orientationOn
            ? "Analytical with φ needs exactly 3 unlocked rotational joints"
            : "Analytical needs exactly 2 unlocked rotational joints";
        return
    }


    const result = runSolver(method, joints, target, settings, iterationLimit ?? settings.maxIterations);
    rememberRun(result, method, settings);
    updateSolverReadout(joints, target, settings);
    if (iterationLimit == 1) {
        updateStepReadout(result);
    } else {
        document.getElementById("stepReadout").textContent = "";
    }
    checkIKChallenges(result, method, joints, target, settings);

    // Give the angles to the boxes, then draw() treats it like normal FK
    if (runMode == "easing") {
        easeArm(before, joints.map(joint => joint.theta));
    } else {
        applyThetas(joints.map(joint => joint.theta));
    }
}

function applyThetas(thetas) {
    thetas.forEach((theta, i) => {
        if (jointTypes[i] != "prismatic" && !lockedJoints[i]) {
            setJointTheta(i, toDegrees(theta)); // back to degrees for the boxes
        }
    });
}




// Keeps the run around for the trail, the chart and the analysis panels
// solving something that's already solved does nothing, so don't let that wipe the interesting run
function rememberRun(result, method, settings) {
    const problem = getProblemKey();
    const key = JSON.stringify([problem, method, settings]);
    const sameRun = lastRun?.key == key;

    if (sameRun && result.movement < 1e-9) {
        return
    }

    if (sameRun && runMode == "step" && method != "analytical") {
        // Stepping, or pressing solve halfway: add on to what's already there
        lastRun.history.push(...result.history.slice(1));
        lastRun.errors.push(...result.errors.slice(1));
        lastRun.iterations += result.iterations;
    } else {
        lastRun = { key, problem, method, history: result.history, errors: result.errors, iterations: result.iterations };
    }

    // An old race isn't about this target anymore
    if (raceResults && raceResults.problem != problem) {
        clearRace();
    }
}




function updateSolverReadout(joints, target, settings) {
    const error = getSolverError(joints, target);
    const readout = document.getElementById("solverReadout"); // the little text under the solver buttons
    const parts = [];

    if (lastRun.method == "analytical") {
        parts.push("Solved in one go");
    } else {
        parts.push(`Iterations: ${lastRun.iterations}`);
    }

    parts.push(`Error: ${Math.hypot(error.x, error.y).toFixed(3)}`);
    if (orientationOn) {
        parts.push(`φ error: ${formatAngle(toDegrees(error.phi))}`);
    }
    if (getErrorSize(error) > Math.max(settings.tolerance, 0.0005) && runMode != "step") {
        parts.push("didn't get there");
    }


    // Bounded snaps any link under the ground back up inside draw(), that moves the end off the target the solver found
    // the solver doesn't know about the ground, so the least we can do is say so
    const belowGround = getSolverPoints(joints).slice(1).some(point => point.y < -0.001);
    if (bounded && belowGround) {
        parts.push("Ground pushed the arm off target");
    }

    readout.textContent = parts.join(" · ");
}




// What this one step did: every joint's turn and how much closer it got
function updateStepReadout(result) {
    const output = document.getElementById("stepReadout");

    if (result.iterations == 0) {
        output.textContent = "Already within tolerance, nothing left to step.";
        return
    }

    const [before, after] = result.history;
    const turns = after.map((theta, i) => {
        const turn = toDegrees(wrapAngle(theta - before[i]));
        return `<span style="white-space: nowrap;"><span class="dot smallDot" style="background-color: ${jointColorsInOrder[i]};"></span>Δθ<sub>${i + 1}</sub> ${turn > 0 ? "+" : ""}${formatAngle(turn)}</span>`;
    });

    output.innerHTML = `Error ${result.errors[0].toFixed(3)} → ${result.errors[1].toFixed(3)}<br>${turns.join(" &nbsp;")}`;
}




// Easing: glide from the old angles to the solved ones instead of jumping
function easeArm(from, to) {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        applyThetas(to);
        return
    }

    const startTime = performance.now();

    function nextFrame(now) {
        const progress = clamp((now - startTime) / EASE_TIME_MS, 0, 1);
        const smooth = progress * progress * (3 - 2 * progress); // slow start, slow end

        applyThetas(from.map((theta, i) => theta + (to[i] - theta) * smooth));
        easeFrame = progress < 1 ? requestAnimationFrame(nextFrame) : null;
        draw();
    }

    easeFrame = requestAnimationFrame(nextFrame);
}

function cancelEase() {
    if (easeFrame !== null) {
        cancelAnimationFrame(easeFrame);
        easeFrame = null;
    }
}




// Puts every unlocked joint back to a slightly bent pose and clears the readout
// not 0, since straight is the one pose the jacobian can't move out of
function resetIK() {
    cancelEase();
    applyThetas(getResetThetas(getSolverJoints()));

    resetIKReadouts();
    resetSelfMotion();
    draw();
}

function getResetThetas(joints) {
    return joints.map(joint => {
        if (!joint.canMove) {
            return joint.theta
        }
        return clamp(toRadians(RESET_BEND_DEGREES), joint.min, joint.max);
    });
}




// Presets, every one of them shows something specific
// Data format: arm is what buildArm() takes, the rest is optional
const presets = {
    singular: {
        arm: [{ length: 2, theta: 0 }, { length: 2, theta: 0 }],
        target: [2.5, 0], method: "pseudoinverse", mode: "step", analysis: "jacobian",
        note: "The arm is straight and the target is right along it. No joint can pull the end inwards, so stepping does nothing. Nudge the target up a little and step again."
    },
    outOfReach: {
        arm: [{ length: 2, theta: 40 }, { length: 1, theta: 20 }],
        target: [3.2, 2], method: "dls", mode: "live",
        note: "The links add up to 3, the target is further than that. Compare what each solver does when there is no answer."
    },
    redundant: {
        arm: [{ length: 1.5, theta: 80 }, { length: 1.5, theta: -40 }, { length: 1, theta: -40 }, { length: 1, theta: -30 }],
        target: [2.5, 2], method: "dls", mode: "live",
        note: "4 joints for 2 numbers (x and y), so there are endless answers. Use the self-motion slider to move through them."
    },
    tightLimits: {
        arm: [{ length: 2, theta: 90, min: 45, max: 135 }, { length: 1.5, theta: -30, min: -60, max: 60 }, { length: 1, theta: -20, min: -45, max: 45 }],
        target: [2, 3], method: "ccd", mode: "live",
        note: "Every joint can only turn a little. The shaded area is where the arm can really go, much less than the full ring."
    },
    scara: {
        arm: [{ length: 2.5, theta: 50, min: -130, max: 130 }, { length: 2, theta: -80, min: -145, max: 145 }],
        target: [3, 1.5], method: "analytical", mode: "live", analysis: "triangle",
        note: "Like a SCARA pick and place robot seen from above. Those really use the analytical answer since it's instant."
    },
    localMinimum: {
        arm: [{ length: 2, theta: 30, min: 0, max: 100 }, { length: 2, theta: 60, min: -150, max: 150 }],
        target: [2.6, 0.2], method: "dls", mode: "step",
        note: "There is an answer, but with the elbow bent the other way. The jacobian solvers only go downhill, so they run into joint 1's limit and stay there. Try CCD after."
    }
};

function applyPreset(name) {
    const preset = presets[name];
    const note = document.getElementById("presetNote");
    if (!preset) {
        note.textContent = "";
        return
    }

    // Step first, so nothing solves before the whole preset is in place
    runModeSelectAndUnselect("step");
    orientationToggle(false);
    boundedToggle(false);
    document.getElementById("solverMethod").value = preset.method;
    updateSolverOptions();

    buildArm(preset.arm);
    resetIKReadouts();
    document.getElementById("targetX").value = preset.target[0].toFixed(2);
    document.getElementById("targetY").value = preset.target[1].toFixed(2);
    if (preset.analysis) {
        document.getElementById("analysisTypeSelect").value = preset.analysis;
        setRightSidebarOpen(true);
    }

    note.textContent = preset.note;
    runModeSelectAndUnselect(preset.mode);
}

function resetIKReadouts() {
    lastRun = null;
    clearRace();
    document.getElementById("solverReadout").textContent = "";
    document.getElementById("stepReadout").textContent = "";
}




// Self motion: slides through every pose that has the end effector in the same spot
// poses that were already visited are remembered, so sliding back goes back the exact same way
const SELF_MOTION_STEP = 0.02; // radians per slider tick
let selfMotionPath = null;

function isRedundant() {
    const movable = getSolverJoints().filter(joint => joint.canMove).length;
    return movable > (orientationOn ? 3 : 2);
}

function resetSelfMotion() {
    selfMotionPath = null;
    document.getElementById("selfMotionSlider").value = 0;
}

function moveSelfMotion() {
    cancelEase();
    const slider = document.getElementById("selfMotionSlider");
    const joints = getSolverJoints();
    if (!isRedundant()) {
        return
    }

    if (!selfMotionPath) {
        // Hold on to where the end is now, not to the target, since it might not be there yet
        const end = getSolverPoints(joints).at(-1);
        const firstMovable = joints.findIndex(joint => joint.canMove);
        selfMotionPath = {
            goal: { x: end.x, y: end.y, phi: orientationOn ? getSolverPhi(joints) : null },
            poses: { 0: joints.map(joint => joint.theta) },
            directions: { 0: joints.map((joint, i) => i == firstMovable ? 1 : 0) }
        };
    }

    // Walk from the middle to the slider one tick at a time, only calculating the ticks that are new
    const wanted = parseInt(slider.value);
    const side = Math.sign(wanted);
    const { goal, poses, directions } = selfMotionPath;
    let tick = 0;

    while (tick != wanted) {
        const next = tick + side;

        if (!poses[next]) {
            joints.forEach((joint, i) => joint.theta = poses[tick][i]);
            const direction = moveInNullSpace(joints, goal, SELF_MOTION_STEP * side, directions[tick]);
            if (!direction) {
                break; // a joint limit, can't go further this way
            }
            poses[next] = joints.map(joint => joint.theta);
            directions[next] = direction;
        }
        tick = next;
    }

    slider.value = tick;
    applyThetas(poses[tick]);
    draw();
}




// Runs all 6 solvers on the same target from the same pose (the reset one), nothing on the canvas moves
let raceResults = null;

function raceSolvers() {
    if (jointsNow == 0) {
        document.getElementById("solverReadout").textContent = "Add a joint first";
        return
    }

    const settings = getSolverSettings();
    const target = getTarget();
    const start = getSolverJoints();
    getResetThetas(start).forEach((theta, i) => start[i].theta = theta);

    raceResults = { problem: getProblemKey(), runs: {} };
    Object.keys(solverNames).forEach(method => {
        if (method == "analytical" && !canSolveAnalytical(start, target)) {
            return
        }
        const result = runSolver(method, copyJoints(start), target, settings, settings.maxIterations);
        result.solved = result.errors.at(-1) <= settings.tolerance + 1e-9;
        raceResults.runs[method] = result;
    });

    updateRaceTable();
    checkRaceChallenge();
    draw();
}

function clearRace() {
    raceResults = null;
    updateRaceTable();
}

function updateRaceTable() {
    const table = document.getElementById("raceTable");
    if (!raceResults) {
        table.style.display = "none";
        return
    }

    const rows = Object.keys(solverNames).map(method => {
        const run = raceResults.runs[method];
        const name = `<td class="tableStart"><span class="dot smallDot" style="background-color: ${solverColors[method]};"></span>${solverNames[method]}</td>`;

        if (!run) {
            return `<tr>${name}<td colspan="3">doesn't work for this arm</td></tr>`;
        }
        return `
            <tr>
                ${name}
                <td>${method == "analytical" ? "formula" : run.iterations}${run.solved ? "" : " ✗"}</td>
                <td>${run.errors.at(-1).toFixed(3)}</td>
                <td>${formatAngle(toDegrees(run.movement), 0)}</td>
            </tr>
        `;
    });

    table.style.display = "";
    table.tBodies[0].innerHTML = rows.join("");
}




// Plugs the solved angles into the FK equations, they should land right back on the target
function checkWithFK() {
    const output = document.getElementById("fkCheckReadout");
    if (jointsNow == 0) {
        output.textContent = "Add a joint first";
        return
    }

    document.getElementById("jointAnalysisSelect").value = jointsNow - 1;
    document.getElementById("analysisTypeSelect").value = "equations";
    setRightSidebarOpen(true);
    draw();

    const end = getJointFrames().at(-1);
    const target = getTarget();
    const distance = Math.hypot(end.x - target.x, end.y - target.y);
    const matches = distance < 0.01;

    output.textContent = `FK gives (${formatNumber(end.x)}, ${formatNumber(end.y)}), target is (${formatNumber(target.x)}, ${formatNumber(target.y)}) ${matches ? "✓ they match" : `✗ ${distance.toFixed(2)} apart`}`;
}
