// FK: you pick the angles, the arm shows where the end effector lands
// Getting data must come from this file, since the parameters are going to be unique.
// Give all parameter data into a list
// Give list to shared2d.js


const END_GRAB_RADIUS_PX = 30; // the gripper is big, so the grab area is too
const THETA_STEP = 0.5; // degrees, sliders and dragging both land on this
const MAX_TRACE_POINTS = 3000;
const CHALLENGE_DISTANCE = 0.05; // how close counts as reaching it

let draggingEnd = false;
let draggedIntoPlace = false; // the current pose came from dragging, not from the angles
let traceOn = false;
let tracePoints = [];


// Reach these by hand. The last one is the first one again but bent the other way, which is what the elbow buttons do in IK
const fkChallenges = [
    { x: 2, y: 1, text: "Reach (2, 1) by hand" },
    { x: -1, y: 2.5, text: "Reach (-1, 2.5)" },
    { x: 2, y: 1, text: "Reach (2, 1) again, but with the elbow bent the other way", otherElbow: true }
];
let challengeIndex = -1; // -1 means no challenge running
let challengeSolved = false;
let firstElbowSide = 0; // which way joint 2 was bent on challenge 1






function addJointToList(jointListContainer, isGripper) {
    if (jointsNow == 0) {
        document.getElementById("emptyJointListElement").remove();
    }

    const jointIndex = jointsNow;
    const jointItem = `
        <div class="joint">
            <p class="jointName"><span class="dot" style="background-color: ${jointColorsInOrder[jointIndex]};"></span>Joint ${jointIndex + 1}</p>
            <label class="jointParameter">
                <span class="jointParameterLabels">θ<sub>${jointIndex + 1}</sub></span>
                <input type="range" min="-180" max="180" step="${THETA_STEP}" value="30" id="sliderInputJointTheta${jointIndex}">
                <span class="numberInput thetaInput"><input type="number" class="num" value="30" step="${THETA_STEP}" id="numberInputJointTheta${jointIndex}"><span class="unit" aria-hidden="true">°</span></span>
            </label>

            <label class="jointParameter">
                <span class="jointParameterLabels">L<sub>${jointIndex + 1}</sub></span>
                <input type="range" min="0.2" max="5" step="0.1" value="2" id="sliderInputJointLength${jointIndex}">
                <span class="numberInput"><input type="number" class="num" value="2.0" step="0.1" id="numberInputJointLength${jointIndex}"></span>
            </label>

            <label class="jointParameter">
                <span class="jointPrismaticOrRotational">
                    <button id="selectRotationalJointForJoint${jointIndex}">Rotational</button>
                    <button id="selectPrismaticJointForJoint${jointIndex}">Prismatic</button>
                </span>
            </label>
        </div>
    `;


    jointListContainer.insertAdjacentHTML('beforeend', jointItem);

    // Limit row only shows up for prismatic joints, it sits where theta was. 
    // In real joints each joint has its max length
    const limitItem = `
        <label class="jointParameter" id="limitParameterForJoint${jointIndex}" style="display: none;">
            <span class="jointParameterLabels">Lim</span>
            <input type="range" min="0.2" max="5" step="0.1" value="5" id="sliderInputJointLimit${jointIndex}">
            <span class="numberInput"><input type="number" class="num" value="5.0" step="0.1" id="numberInputJointLimit${jointIndex}"></span>
        </label>
    `;

    const thetaParameter = document.getElementById(`sliderInputJointTheta${jointIndex}`).closest(".jointParameter");
    thetaParameter.insertAdjacentHTML('afterend', limitItem);

    jointTypes[jointIndex] = "rotational";
    document.getElementById(`selectRotationalJointForJoint${jointIndex}`).classList.add("chosen");

    // adding the option in detailed joint analysis
    const analysisItem = `
        <option value=${jointIndex}>Joint ${jointIndex + 1}</option>
    `
    document.getElementById("jointAnalysisSelect").insertAdjacentHTML("beforeend", analysisItem);
}




// Switches a joint between rotational and prismatic, swapping theta for the limit row

function setJointType(jointIndex, type) {
    jointTypes[jointIndex] = type;


    const thetaParameter = document.getElementById(`sliderInputJointTheta${jointIndex}`).closest(".jointParameter");
    const limitParameter = document.getElementById(`limitParameterForJoint${jointIndex}`);
    const rotationalButton = document.getElementById(`selectRotationalJointForJoint${jointIndex}`);
    const prismaticButton = document.getElementById(`selectPrismaticJointForJoint${jointIndex}`);



    if (type == "prismatic") {
        thetaParameter.style.display = "none";
        limitParameter.style.display = "";
        prismaticButton.classList.add("chosen");
        rotationalButton.classList.remove("chosen");
    } else {
        limitParameter.style.display = "none";
        thetaParameter.style.display = "";
        rotationalButton.classList.add("chosen");
        prismaticButton.classList.remove("chosen");
    }

    draw();



}





window.addEventListener("DOMContentLoaded", () => {
    const jointList = document.getElementById("jointList");
    const addJointButton = document.getElementById("addJoint");
    const removeJointButton = document.getElementById("removeJoint");



    // Syncs between slider + numberical input
    // Sliders use input and boxes use change because boxes can actually go out of bounds and should only
    // update once users click off. Sliders are locked so are safe to use input

    jointList.addEventListener("input", (event) => {
        if (event.target.type !== "range") return;
        const box = event.target.closest(".jointParameter").querySelector("input[type=number]");
        box.value = event.target.value;
        draggedIntoPlace = false;
        draw();
    });
    jointList.addEventListener("change", (event) => {
        const box = event.target;
        if (box.type !== "number") return;


        if (box.id.startsWith("numberInputJointTheta")) {
            box.value = Math.min(180, Math.max(-180, box.value)); // an emptied box becomes 0
        }
        if (box.id.startsWith("numberInputJointLength") && bounded) {
            box.value = Math.min(5, Math.max(0, box.value));
        }
        if (box.id.startsWith("numberInputJointLimit")  && bounded) {
            box.value = Math.min(5, Math.max(0.2, box.value));
        }



        box.closest(".jointParameter").querySelector("input[type=range]").value = box.value;
        draggedIntoPlace = false;
        draw();

    });



    // Buttons don't fire change events so the joint type buttons get their own click listener
    jointList.addEventListener("click", (event) => {
        const button = event.target.closest("button");
        if (!button) return;

        if (button.id.startsWith("selectRotationalJointForJoint")) {
            setJointType(parseInt(button.id.replace("selectRotationalJointForJoint", "")), "rotational");
        }

        if (button.id.startsWith("selectPrismaticJointForJoint")) {
            setJointType(parseInt(button.id.replace("selectPrismaticJointForJoint", "")), "prismatic");
        }
    });




    
    addJointButton.addEventListener("click", () => {
        addNextJoint();
        draw();
    });

    removeJointButton.addEventListener("click", () => {
        removeLastJoint();
        draw();
    });

    document.getElementById("showTrace").addEventListener("change", event => {
        traceOn = event.target.checked;
        tracePoints = [];
        draw();
    });

    document.getElementById("startChallenge").addEventListener("click", startNextChallenge);
    document.getElementById("stopChallenge").addEventListener("click", stopChallenge);

    // Either analysis dropdown changing just redraws, draw() refreshes the analysis box too
    ["jointAnalysisSelect", "analysisTypeSelect"].forEach(id => document.getElementById(id)?.addEventListener("change", draw));
    document.addEventListener('click', e => e.target.closest('.sectionTitle')?.parentElement.classList.toggle('collapsed'));

    restoreArm();
});




function restoreArm() {
    loadSavedArm();
    tracePoints = [];
    draw();
}




function addNextJoint() {
    if (jointsNow == 6) {
        return
    }

    addJointToList(document.getElementById("jointList"));
    jointsNow++;
    tracePoints = []; // the end effector jumps, so the old trace doesn't connect anymore
}

function removeLastJoint() {
    if (jointsNow == 0) {
        return
    }

    const jointList = document.getElementById("jointList");
    jointsNow--;
    jointTypes.length = jointsNow;
    tracePoints = [];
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




// Rounded to the slider step so the slider, the box and the drawing always agree
function setJointTheta(jointIndex, degrees) {
    const rounded = Math.round(degrees / THETA_STEP) * THETA_STEP + 0; // + 0 turns -0 into 0
    setJointInput(`JointTheta${jointIndex}`, rounded);
}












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




// Dragging the end effector: you pick the position and the angles get found, which is exactly what IK is
// uses damped least squares from solvers2d.js since it's the calmest one
function getEndEffector() {
    return getJointFrames().at(-1) ?? { x: 0, y: 0 };
}

function canGrabAt(screenX, screenY) {
    return jointsNow > 0 && getPointerDistance(screenX, screenY, getEndEffector()) < END_GRAB_RADIUS_PX * Math.max(1, zoom);
}

function grabAt(screenX, screenY) {
    draggingEnd = canGrabAt(screenX, screenY);
    return draggingEnd;
}

function dropGrabbed() {
    draggingEnd = false;
    draw();
}

function dragTo(screenX, screenY) {
    draggedIntoPlace = true;

    const pointer = screenToWorld(screenX, screenY);
    const joints = getJointFrames().map(frame => ({
        theta: toRadians(frame.theta),
        length: frame.length,
        min: -Math.PI,
        max: Math.PI,
        canMove: !frame.prismatic
    }));

    runSolver("dls", joints, { x: pointer.x, y: pointer.y, phi: null }, DEFAULT_SOLVER_SETTINGS, 30);


    // Absolute mode wants every angle measured from the ground instead of the last link
    let phi = 0;
    joints.forEach((joint, i) => {
        phi += joint.theta;
        if (!joint.canMove) {
            return
        }

        if (relative) {
            setJointTheta(i, toDegrees(wrapAngle(joint.theta)));
        } else {
            setJointTheta(i, toDegrees(wrapAngle(phi)));
        }
    });

    draw();
}




// Canvas drawing that only FK has, draw() in shared2d.js calls these
function drawFKUnderlay() {
    if (traceOn && tracePoints.length > 1) {
        drawPath(tracePoints, "rgba(50, 120, 230, 0.7)", 2);
    }
}

function drawFKOverlay() {
    if (challengeIndex >= 0) {
        const goal = fkChallenges[challengeIndex];
        const { x, y } = worldToScreen(goal);

        // The ring is the actual distance that counts
        c.beginPath();
        c.arc(x, y, Math.max(8, CHALLENGE_DISTANCE * 100 * zoom), 0, Math.PI * 2);
        c.lineWidth = 3;
        c.strokeStyle = challengeSolved ? "rgb(30, 160, 45)" : jointColorsInOrder[0];
        c.stroke();
        drawDot(goal, 3, "rgb(17, 17, 17)");
    }

    if (draggingEnd) {
        drawCanvasText("you pick x, y → the angles get found. That's IK!", getEndEffector(), 0, -70 * zoom - 10);
    }
}




function updateFKPanels() {
    const end = getEndEffector();

    if (traceOn && jointsNow > 0) {
        const last = tracePoints.at(-1);

        if (!last || Math.hypot(end.x - last.x, end.y - last.y) > 0.01) {
            tracePoints.push({ x: end.x, y: end.y });
        }
        if (tracePoints.length > MAX_TRACE_POINTS) {
            tracePoints.shift();
        }
    }

    checkChallenge();
}




// Challenges
function startNextChallenge() {
    if (challengeIndex == -1 || challengeIndex == fkChallenges.length - 1) {
        // Everyone starts with the same 2 link arm, otherwise the elbow one doesn't make sense
        challengeIndex = 0;
        firstElbowSide = 0;
        relativeToggle(true);
        buildArm([{ length: 2, theta: 60 }, { length: 2, theta: 30 }]);
    } else {
        challengeIndex++;
    }

    challengeSolved = false;
    draggedIntoPlace = false;
    draw();
}

function stopChallenge() {
    challengeIndex = -1;
    draw();
}

function checkChallenge() {
    const text = document.getElementById("challengeText");
    const startButton = document.getElementById("startChallenge");
    const stopButton = document.getElementById("stopChallenge");

    if (challengeIndex == -1) {
        text.textContent = "Move the end effector to a point using only the angles. It's harder than it sounds.";
        startButton.textContent = "Start (sets up a 2-link arm)";
        startButton.disabled = false;
        stopButton.style.display = "none";
        return
    }


    const goal = fkChallenges[challengeIndex];
    const end = getEndEffector();
    const distance = Math.hypot(end.x - goal.x, end.y - goal.y);
    const elbowSide = Math.sign(Math.sin(toRadians(getJointFrames()[1]?.theta ?? 0)));
    const wrongElbow = goal.otherElbow && elbowSide == firstElbowSide;

    // Dragging the end effector would be cheating, that's IK doing it for you
    if (!challengeSolved && !draggedIntoPlace && jointsNow > 0 && distance < CHALLENGE_DISTANCE && !wrongElbow) {
        challengeSolved = true;
        if (challengeIndex == 0) {
            firstElbowSide = elbowSide;
        }
    }


    stopButton.style.display = "";
    startButton.disabled = !challengeSolved;
    startButton.textContent = challengeIndex == fkChallenges.length - 1 ? "Play again" : "Next";

    if (challengeSolved && challengeIndex == fkChallenges.length - 1) {
        text.innerHTML = `✓ All done! Same point, two different sets of angles. Now <a href="ik2d.html">let IK find them for you →</a>`;
    } else if (challengeSolved) {
        text.textContent = `✓ Got it, ${distance.toFixed(3)} away.`;
    } else if (draggedIntoPlace) {
        text.textContent = "Dragging doesn't count here, use the angles!";
    } else if (wrongElbow && distance < CHALLENGE_DISTANCE) {
        text.textContent = "That's the same elbow as before, try bending joint 2 the other way.";
    } else {
        text.textContent = `${challengeIndex + 1}/${fkChallenges.length}: ${goal.text}. Distance left: ${distance.toFixed(2)} (needs ${CHALLENGE_DISTANCE})`;
    }
}
