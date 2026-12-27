



const methodNotes = {
    analytical: {
        pros: "Exact and instant, gives you both elbows.",
        cons: "Only exists for simple arms like this 2-link one.",
        pseudocode:
`c2 = (x² + y² − L1² − L2²) / (2·L1·L2)
if |c2| > 1: out of reach
θ2 = ±acos(c2)          // the 2 elbows
θ1 = atan2(y, x)
   − atan2(L2·sin θ2, L1 + L2·cos θ2)`
    },
    transpose: {
        pros: "Cheapest step, never divides by anything so it can't blow up.",
        cons: "Slows down a lot near the end, needs many iterations.",
        pseudocode:
`repeat until |e| < tolerance:
    e = target − end(θ)
    J = jacobian(θ)
    α = how far to go so the end lands closest
    θ = θ + α · Jᵀ · e`
    },
    pseudoinverse: {
        pros: "Very few iterations when the arm is nicely bent.",
        cons: "Goes crazy near singularities (straight arm) or out of reach.",
        pseudocode:
`repeat until |e| < tolerance:
    e = target − end(θ)
    J = jacobian(θ)
    θ = θ + Jᵀ · (J·Jᵀ)⁻¹ · e
    // J·Jᵀ almost 0 → the inverse is huge`
    },
    dls: {
        pros: "Pseudoinverse with a safety net, stays calm near singularities.",
        cons: "You have to pick λ: too big is slow, too small is jumpy again.",
        pseudocode:
`repeat until |e| < tolerance:
    e = target − end(θ)
    J = jacobian(θ)
    θ = θ + Jᵀ · (J·Jᵀ + λ²·I)⁻¹ · e
    // λ² keeps it from dividing by 0`
    },
    ccd: {
        pros: "No matrices, simple, handles joint limits well.",
        cons: "The last joints do most of the turning, so poses can look curled up.",
        pseudocode:
`repeat until |e| < tolerance:
    for every joint, last one first:
        a = angle from joint to end
        b = angle from joint to target
        turn the joint by b − a`
    },
    fabrik: {
        pros: "Usually the fewest iterations, natural looking poses, no matrices.",
        cons: "Thinks in points, so joint limits get forced on afterwards.",
        pseudocode:
`repeat until |e| < tolerance:
    // backward
    p[n] = target
    for i = n−1 … 0:
        put p[i] at distance L[i] from p[i+1]
    // forward
    p[0] = base
    for i = 0 … n−1:
        put p[i+1] at distance L[i] from p[i]
turn the points back into angles`
    }
};

function updateMethodNotes(method) {
    const { pros, cons, pseudocode } = methodNotes[method];
    document.getElementById("methodNote").innerHTML = `<b>+</b> ${pros}<br><b>−</b> ${cons}`;
    document.getElementById("pseudocodeText").textContent = pseudocode;
}




// PREDICT, THEN REVEAL
// Solve asks 2 questions first, and everything that would give the answer away is hidden until then
let quizRevealed = false;

function isAnswerHidden() {
    return document.getElementById("quizToggle").checked && !quizRevealed;
}

function updateQuizMode() {
    const quizOn = document.getElementById("quizToggle").checked;
    document.getElementById("quizBox").style.display = "none";
    document.getElementById("quizResult").textContent = quizOn ? "Move the target somewhere, then press Solve." : "";

    // Live would solve it before you can guess
    if (quizOn && runMode == "live") {
        runModeSelectAndUnselect("easing");
    } else {
        updateReachStatus();
    }
}

// Gives back true if it's waiting for an answer, then the solve button does nothing yet
function askPrediction() {
    if (!isAnswerHidden() || jointsNow == 0) {
        return false
    }

    document.getElementById("quizBox").style.display = "";
    document.getElementById("quizResult").textContent = "";
    return true
}

function revealPrediction() {
    const reachGuess = document.getElementById("quizReach").value;
    const turnGuess = document.getElementById("quizTurn").value;

    // Solve a copy to know the answer, the real arm glides there right after
    const method = document.getElementById("solverMethod").value;
    const joints = getSolverJoints();
    const target = getTarget();
    const startTheta = joints[0].theta;
    if (method == "analytical" && !canSolveAnalytical(joints, target)) {
        document.getElementById("quizResult").textContent = "Analytical can't solve this arm, pick another solver first.";
        return
    }
    const settings = getSolverSettings();
    runSolver(method, joints, target, settings, settings.maxIterations);

    // The arm goes straight from the old angle to the new one, so the sign of the difference is the way it turns
    const turn = toDegrees(joints[0].theta - startTheta);
    let turnAnswer = "barely";
    if (turn > 5) {
        turnAnswer = "counterclockwise";
    } else if (turn < -5) {
        turnAnswer = "clockwise";
    }


    quizRevealed = true;
    solveIK();
    showReachStatus();
    draw();

    const reachAnswer = canReachTarget ? "yes" : "no";
    document.getElementById("quizBox").style.display = "none";
    document.getElementById("quizResult").innerHTML = `
        ${reachGuess == reachAnswer ? "✓" : "✗"} Reachable: ${reachAnswer}<br>
        ${turnGuess == turnAnswer ? "✓" : "✗"} Joint 1 turned ${turnAnswer} (${turn > 0 ? "+" : ""}${formatAngle(turn)})
    `;
}




// CHALLENGES
const BLOW_UP_TURNS = 10; // full circles in one step
let elbowsFound = { problem: "", sides: new Set() };

const ikChallenges = [
    { text: "Find both elbows for the same target", hint: "2 joints, analytical, then click the ghost arm.", done: false },
    { text: "Make the pseudoinverse blow up", hint: `Get it to ask a joint for more than ${BLOW_UP_TURNS} full circles in one step. Where is the ellipse a line?`, done: false },
    { text: "Beat CCD's iteration count", hint: "Pick a solver you think is faster, then race. Analytical doesn't count.", done: false }
];

function finishChallenge(index) {
    if (ikChallenges[index].done) {
        return
    }
    ikChallenges[index].done = true;
    showChallenges();
}

function showChallenges() {
    document.getElementById("challengeList").innerHTML = ikChallenges.map(challenge => `
        <div class="challenge ${challenge.done ? "done" : ""}">
            <span>${challenge.done ? "✓" : "○"}</span>
            <div>${challenge.text}<p class="smallLabel">${challenge.hint}</p></div>
        </div>
    `).join("");
}

// Called after every solve
function checkIKChallenges(result, method, joints, target, settings) {
    const solved = getErrorSize(getSolverError(joints, target)) <= settings.tolerance + 1e-9;

    if (jointsNow == 2 && solved) {
        const problem = getProblemKey();
        if (elbowsFound.problem != problem) {
            elbowsFound = { problem, sides: new Set() };
        }

        const side = Math.sin(joints[1].theta);
        if (Math.abs(side) > 0.02) { // straight has no side
            elbowsFound.sides.add(Math.sign(side));
        }
        if (elbowsFound.sides.size == 2) {
            finishChallenge(0);
        }
    }

    if (method == "pseudoinverse" && result.biggestTurn > BLOW_UP_TURNS * 2 * Math.PI) {
        finishChallenge(1);
    }
}

function checkRaceChallenge() {
    const picked = raceResults.runs[document.getElementById("solverMethod").value];
    const isIterative = document.getElementById("solverMethod").value != "analytical";

    if (picked && isIterative && picked.solved && picked.iterations < raceResults.runs.ccd.iterations) {
        finishChallenge(2);
    }
}




window.addEventListener("DOMContentLoaded", () => {
    showChallenges();
    document.getElementById("quizReveal").addEventListener("click", revealPrediction);
});
