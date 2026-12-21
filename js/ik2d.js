// We will approach IK as, we convert IK results into FK joint data, then pass it in the same way.
// solver writes each solved angle into numberInputJointTheta{i}, then draw()s in shared2d.js draws




// Getting data and params must come from this file, since the parameters are going to be unique.
// global IK state prep for the future
let lockedJoints = [];
let orientationOn = false, elbowUp = true; // same idea as relative/bounded in shared2d.js
let runMode = "live"; // "live", "step" or "ease"
let reachableStatus = "";
let outerRadius;
let innerRadius;


// IK solver settings
const maxIterations = 100;
const tolerance = 0.001;
const damping = 0.5; // for damped least squares


// New things to add

 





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
                <input type="range" min="-180" max="180" step="1" value="0" id="sliderInputJointTheta${jointIndex}" disabled style="pointer-events: none; opacity: 0.6;">
                <span class="numberInput thetaInput"><input type="number" class="num" value="0" step="1" id="numberInputJointTheta${jointIndex}" readonly tabindex="-1" style="background-color: var(--hover); pointer-events: none;"><span class="unit" aria-hidden="true">°</span></span>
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
}










// Reach status line under the target
// the arm can reach anything in a ring: outer radius is every link stretched out, inner radius is the hole left when the longest link can't be folded back far enough by the others
function updateReachStatus() {
    const lengths = [];
    for (let i = 0; i < jointsNow; i++) {
        lengths.push(parseFloat(document.getElementById(`numberInputJointLength${i}`).value) || 0); // an emptied box counts as 0
    }

    outerRadius = lengths.reduce((total, length) => total + length, 0); // Reaching out
    innerRadius = Math.max(0, 2 * Math.max(0, ...lengths) - outerRadius); // Reaching in

    // target from base dist
    const targetX = parseFloat(document.getElementById("targetX").value) || 0;
    const targetY = parseFloat(document.getElementById("targetY").value) || 0;
    const targetDistance = Math.hypot(targetX, targetY);



    // Within 0.05 of either radius counts as the edge, that's where the arm is fully stretched or folded (singularities)
    let reachColor = "rgb(30, 160, 45)";
    let textgiven = "Reachable";
    reachableStatus = 2; // index into jointColorsInOrder for the donut: 2 green, 0 red, 3 yellow

    if (jointsNow == 0) {
        reachColor = "rgb(215, 45, 45)";
        textgiven = "Add a joint to start";
        reachableStatus = "";
    } else if (targetDistance > outerRadius || targetDistance < innerRadius) {
        reachColor = "rgb(215, 45, 45)";
        textgiven = "Out of reach";
        reachableStatus = 0;
    } else if (Math.abs(targetDistance - outerRadius) < 0.05 
               || (innerRadius > 0 && Math.abs(targetDistance - innerRadius) < 0.05)) {
        reachColor = "rgb(210, 150, 0)";
        textgiven = "Edging";
        reachableStatus = 3;
    }


    document.getElementById("reachStatus").style.setProperty("--reachColor", reachColor);
    document.getElementById("reachStatusText").textContent = textgiven;
    document.getElementById("reachRange").textContent = `${innerRadius.toFixed(2)} ≤ r ≤ ${outerRadius.toFixed(2)}`;

    // Live mode solves every time something changes
    if (runMode == "live") {
        solveIK(maxIterations);
    }
    draw();
}









// Analytical only works for 2 links and is one formula, we'll show both of the elbow ways as ghosts i think that'll look cool dynamicly
// iterative methods all share the numeric settings, damping only means something for damped least squaresƒ
function updateSolverOptions() {
    const method = document.getElementById("solverMethod").value;
    const iterative = document.getElementById("iterativeOptions");
    const stepButton = document.getElementById("stepButton");

    if (method == "analytical") {
        iterative.style.display = "none";
        stepButton.disabled = true;
    } else {
        iterative.style.display = "";
        stepButton.disabled = false;
    }


}











window.addEventListener("DOMContentLoaded", () => {
    // Syncing code, identical details to line ~117 on fk2d.js
    
    const jointList = document.getElementById("jointList");
    const addJointButton = document.getElementById("addJoint");
    const removeJointButton = document.getElementById("removeJoint");



    jointList.addEventListener("input", (event) => {
        if (event.target.type !== "range") return;
        const box = event.target.closest(".jointParameter").querySelector("input[type=number]");
        box.value = event.target.value;
        draw();
    });
    jointList.addEventListener("change", (event) => {
        const box = event.target;
        if (box.type !== "number") return;


        if (box.id.startsWith("numberInputJointMinAngle") || box.id.startsWith("numberInputJointMaxAngle")) {
            box.value = Math.min(180, Math.max(-180, box.value)); // an emptied box becomes 0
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
        draw();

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





    addJointButton.addEventListener("click", () => {
        if (jointsNow == 6) {
            return
        }
        addJointToList(jointList);
        jointsNow++;
        updateReachStatus();
        draw();
    });


    removeJointButton.addEventListener("click", () => {
        if (jointsNow == 0) {
            return
        }

        jointsNow--;
        jointTypes.length = jointsNow;
        lockedJoints.length = jointsNow;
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
        updateReachStatus();
        draw();
    });



    // Anything that changes the lengths or the target can change whether it's reachable
    document.getElementById("solverMethod").addEventListener("change", updateSolverOptions);

    document.getElementById("solverMethod").addEventListener("change", updateReachStatus);

    document.getElementById("solveButton").addEventListener("click", () => {
        solveIK(maxIterations);
        draw();
    });

    document.getElementById("stepButton").addEventListener("click", () => {
        solveIK(1);
        draw();
    });

    document.getElementById("resetButton").addEventListener("click", resetIK);


    document.getElementById("targetX").addEventListener("input", updateReachStatus);
    document.getElementById("targetY").addEventListener("input", updateReachStatus);

    jointList.addEventListener("input", updateReachStatus);
    jointList.addEventListener("change", updateReachStatus);


    ["jointAnalysisSelect", "analysisTypeSelect"].forEach(id => document.getElementById(id)?.addEventListener("change", draw));
    // Collapsability
    document.addEventListener('click', e => e.target.closest('.sectionTitle')?.parentElement.classList.toggle('collapsed'));
    updateSolverOptions();
    updateReachStatus();

});










function getData() {
    // Data format: [[Joint angle, joint length] ... ] etc
    let allJointsData = [];

    for (let i = 0; i < jointsNow; i++) {
        allJointsData.push([
            document.getElementById(`numberInputJointTheta${i}`).value,
            document.getElementById(`numberInputJointLength${i}`).value
        ])
        allJointsData[i].push(document.getElementById(`numberInputJointLimit${i}`).value);
    }

    return allJointsData;
}

function getIKReachable() {
    return reachableStatus;
}





// Toggling orientation on/off, elbow up/down and the run mode
// NOTE: these are in the html with onclick, same as relativeToggle / boundedToggle in FK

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
}
function runModeSelectAndUnselect(mode) {
    runMode = mode;
    document.getElementById("runModeLiveOption").classList.remove("chosen");
    document.getElementById("runModeStepOption").classList.remove("chosen");
    document.getElementById("runModeEasingOption").classList.remove("chosen");
    if (mode == "live") {
        document.getElementById("runModeLiveOption").classList.add("chosen");
    } else if (mode == "step") {
        document.getElementById("runModeStepOption").classList.add("chosen");
    } else {
        document.getElementById("runModeEasingOption").classList.add("chosen");
    }
}













// IK SOLVER setup
// NOTE: maxIterations, tolerance and damping live at the top of this file with the other globals
function getSolverJoints() {
    // Data shape: [{ theta, length, min, max, canMove } etc... ]
    const allJointsData = getData();
    const joints = [];

    for (let i = 0; i < jointsNow; i++) {
        const prismatic = jointTypes[i] == "prismatic";

        // prismatic joints slide instead of rotate, so their angle stays 0 and the solvers can't turn them
        joints.push({
            theta: prismatic ? 0 : parseFloat(allJointsData[i][0]) * Math.PI / 180,
            length: parseFloat(allJointsData[i][1]) || 0,
            min: parseFloat(document.getElementById(`numberInputJointMinAngle${i}`).value) * Math.PI / 180,
            max: parseFloat(document.getElementById(`numberInputJointMaxAngle${i}`).value) * Math.PI / 180,
            canMove: !prismatic && !lockedJoints[i]
        });
    }


    return joints;
}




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




function getSolverError(joints, target) {
    const end = getSolverPoints(joints).at(-1);
    return { x: target.x - end.x, y: target.y - end.y };
}
function rotateJoint(joint, change) {
    if (!joint.canMove) {
        return
    }

    const theta = joint.theta + change;
    const wrapped = Math.atan2(Math.sin(theta), Math.cos(theta)); 
    joint.theta = Math.min(joint.max, Math.max(joint.min, wrapped)); //clamp
}




// Runs the chosen solver over and over until it's close enough or runs out of tries
// live mode passes maxIterations, step mode passes 1
function solveIK(iterationLimit) {
    if (jointsNow == 0) {
        return
    }

    const method = document.getElementById("solverMethod").value;
    const joints = getSolverJoints();
    const target = {
        x: parseFloat(document.getElementById("targetX").value) || 0, // an emptied box becomes 0
        y: parseFloat(document.getElementById("targetY").value) || 0
    };
    const readout = document.getElementById("solverReadout"); // the little text under the solver buttons

    let iterations = 0;
    let error = getSolverError(joints, target);

    // Analytical isn't iterative, it gets the answer in one go so it skips the loop below
    if (method == "analytical") {
        if (jointsNow != 2 || !joints[0].canMove || !joints[1].canMove) {
            readout.textContent = "Analytical needs exactly 2 unlocked rotational joints";
            return
        }
        solveAnalytical(joints, target);
        error = getSolverError(joints, target);
    }

    // Keep going until the end effector is within tolerance of the target, or we hit the limit
    while (method != "analytical" && iterations < iterationLimit && Math.hypot(error.x, error.y) > tolerance) {
        if (method == "transpose") {
            solveTranspose(joints, error);
        } else if (method == "pseudoinverse") {
            solvePseudoinverse(joints, error);
        } else if (method == "dls") {
            solveDampedLeastSquares(joints, error);
        } else if (method == "ccd") {
            solveCCD(joints, target);
        } else {
            solveFABRIK(joints, target);
        }

        iterations++;
        error = getSolverError(joints, target); // the joints moved, so the error changed
    }

    // Give the angles to the boxes, then draw() treats it like normal FK
    joints.forEach((joint, i) => {
        if (joint.canMove) {
            const degrees = (joint.theta * 180 / Math.PI).toFixed(2); // back to degrees for the boxes
            document.getElementById(`numberInputJointTheta${i}`).value = degrees;
            document.getElementById(`sliderInputJointTheta${i}`).value = degrees;
        }
    });
    readout.textContent = `Iterations: ${iterations} · Error: ${Math.hypot(error.x, error.y).toFixed(3)}`;
}




// Puts every unlocked joint back to 0 and clears the readout
function resetIK() {
    for (let i = 0; i < jointsNow; i++) {
        if (!lockedJoints[i]) {
            document.getElementById(`numberInputJointTheta${i}`).value = 0;
            document.getElementById(`sliderInputJointTheta${i}`).value = 0;
        }
    }
    document.getElementById("solverReadout").textContent = "";
    draw();
}




// SOLVER 1: Analytical (2-link)
// The base, elbow and target make a triangle with 3 known sides, so law of cosines gives the elbow angle directly
function solveAnalytical(joints, target) {
    const L1 = joints[0].length, L2 = joints[1].length;

    // Law of cosines solved for the elbow angle, the top part is (distance to target)² minus both links squared
    // Out of reach goes past -1 to 1, clamping it makes the arm stretch (or fold) as close as it can
    const cosTheta2 = (target.x ** 2 + target.y ** 2 - L1 ** 2 - L2 ** 2) / (2 * L1 * L2);
    let theta2 = Math.acos(Math.min(1, Math.max(-1, cosTheta2))); //clamp, acos breaks outside -1 to 1
    if (elbowUp) {
        theta2 = -theta2; // both signs reach the target, this is the other elbow
    }

    // Angle to the target, minus how much the bent elbow throws it off
    const theta1 = Math.atan2(target.y, target.x) - Math.atan2(L2 * Math.sin(theta2), L1 + L2 * Math.cos(theta2));

    // rotateJoint takes a change, not an angle, so subtract where the joint is now
    rotateJoint(joints[0], theta1 - joints[0].theta);
    rotateJoint(joints[1], theta2 - joints[1].theta);
}




// Jacobian transpose
// The Jacobian has one column per joint: which way the end effector moves if only that joint turns
function getJacobian(joints) {
    const points = getSolverPoints(joints);
    const end = points.at(-1);

    return joints.map((joint, i) => {
        if (!joint.canMove) {
            return { x: 0, y: 0 }; // locked
        }
        return { x: -(end.y - points[i].y), y: end.x - points[i].x };
    });
}




// J J sub t is always a symmetric 2x2, [[a, b], [b, d]]
function getJJT(jacobian) {
    let a = 0, b = 0, d = 0;
    jacobian.forEach(column => {
        a += column.x * column.x;
        b += column.x * column.y;
        d += column.y * column.y;
    });
    return { a, b, d };
}




// Multiplies J sub t by a vector, which gives how much to turn each joint
function applyJacobianTranspose(joints, jacobian, x, y) {
    joints.forEach((joint, i) => rotateJoint(joint, jacobian[i].x * x + jacobian[i].y * y));
}




// Each joint turns by how much it helps the end move towards the target, scaled by a
function solveTranspose(joints, error) {

    const jacobian = getJacobian(joints);
    const { a, b, d } = getJJT(jacobian);
    const moveX = a * error.x + b * error.y;
    const moveY = b * error.x + d * error.y;
    const moveSquared = moveX ** 2 + moveY ** 2;
    
    if (moveSquared < 1e-12) {
        return 
    }

    const alpha = (error.x * moveX + error.y * moveY) / moveSquared;

    applyJacobianTranspose(joints, jacobian, alpha * error.x, alpha * error.y);
}








// Jacobian pseudoinverse
function solvePseudoinverse(joints, error) {

    const jacobian = getJacobian(joints);
    const { a, b, d } = getJJT(jacobian);


    const determinant = a * d - b * b;

    if (determinant > 1e-6) {
        const x = (d * error.x - b * error.y) / determinant;
        const y = (a * error.y - b * error.x) / determinant;
        applyJacobianTranspose(joints, jacobian, x, y);
    } else if (a + d > 1e-6) {

        const x = ((a * error.x + b * error.y) / (a + d)) * ((a * error.x + b * error.y) / (a + d));
        const y = ((b * error.x + d * error.y) / (a + d)) * ((b * error.x + d * error.y) / (a + d));
        applyJacobianTranspose(joints, jacobian, x, y);


    }
}




// SOLVER 4: Damped least squares, Δθ = Jᵀ (J Jᵀ + λ²I)⁻¹ e
// AI
function solveDampedLeastSquares(joints, error) {
    const jacobian = getJacobian(joints);
    let { a, b, d } = getJJT(jacobian);

    a += damping ** 2;
    d += damping ** 2;
    const determinant = a * d - b * b;

    const x = (d * error.x - b * error.y) / determinant;
    const y = (a * error.y - b * error.x) / determinant;
    applyJacobianTranspose(joints, jacobian, x, y);
}





// CCD
function solveCCD(joints, target) {
    for (let i = joints.length - 1; i >= 0; i--) {
        const points = getSolverPoints(joints); // has to be redone since the last joint just moved everything
        const pivot = points[i];
        const end = points.at(-1);

        const endAngle = Math.atan2(end.y - pivot.y, end.x - pivot.x);
        const targetAngle = Math.atan2(target.y - pivot.y, target.x - pivot.x);
        rotateJoint(joints[i], targetAngle - endAngle);
    }
}






// FABRIK
function solveFABRIK(joints, target) {
    const points = getSolverPoints(joints);


    // Puts a point exactly one link length away from another, keeping the direction it was already in
    function pullPoint(from, to, length) {
        const direction = Math.atan2(to.y - from.y, to.x - from.x);
        return { x: from.x + length * Math.cos(direction), y: from.y + length * Math.sin(direction) };
    }



    // Backward
    points[joints.length] = target;
    for (let i = joints.length - 1; i >= 0; i--) {
        points[i] = pullPoint(points[i + 1], points[i], joints[i].length);
    }
    // Forward
    points[0] = { x: 0, y: 0 };
    for (let i = 0; i < joints.length; i++) {
        points[i + 1] = pullPoint(points[i], points[i + 1], joints[i].length);
    }


    let progressiveAngle = 0;
    joints.forEach((joint, i) => {
        const linkAngle = Math.atan2(points[i + 1].y - points[i].y, points[i + 1].x - points[i].x); // world angle of this link
        rotateJoint(joint, linkAngle - progressiveAngle - joint.theta); 
        progressiveAngle += joint.theta;
    });
}


