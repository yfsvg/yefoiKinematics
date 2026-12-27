// Small helpers for the page itself, the same on FK and IK: word explanations, copy buttons and the chart hover




// Any <span class="term" data-term="..."> gets one of these when you hover or tab to it
const glossary = {
    endEffector: "End effector: the very tip of the arm, where the gripper is. It's the part you actually care about.",
    dof: "DOF (degrees of freedom): how many things can move on their own. Here that's one per joint.",
    jointSpace: "Joint space: describing the arm by its angles, like (30°, 45°). It's what the motors understand.",
    taskSpace: "Task space: describing the arm by where the tip is, like (2.4, 1.1). It's what people understand.",
    workspace: "Workspace: every point the end effector can reach. For this arm it's a ring around the base.",
    singularity: "Singularity: a pose where the arm loses a direction it can move in, like when it's fully stretched out.",
    jacobian: "Jacobian: a matrix that turns joint speeds into end effector speed. One column per joint.",
    redundancy: "Redundancy: having more joints than the job needs, so the same point can be reached in endless ways.",
    fk: "FK (forward kinematics): angles in, position out. Always exactly one answer.",
    ik: "IK (inverse kinematics): position in, angles out. Can have no answer, a few, or endless ones."
};




// One tooltip for the whole page. It's fixed so the sidebars can't cut it off
function showTip(text, x, y) {
    const tip = document.getElementById("tooltip");
    tip.textContent = text;
    tip.style.display = "block";

    // Keep it on the screen
    tip.style.left = `${clamp(x, 8, window.innerWidth - tip.offsetWidth - 8)}px`;
    tip.style.top = `${clamp(y, 8, window.innerHeight - tip.offsetHeight - 8)}px`;
}

function hideTip() {
    document.getElementById("tooltip").style.display = "none";
}

function showTermTip(event) {
    const term = event.target.closest?.(".term");
    if (term) {
        const box = term.getBoundingClientRect();
        showTip(glossary[term.dataset.term], box.left, box.bottom + 6);
    }
}

function hideTermTip(event) {
    if (event.target.closest?.(".term")) {
        hideTip();
    }
}




async function copyLatex(button) {
    try {
        await navigator.clipboard.writeText(button.dataset.latex);
        button.textContent = "Copied";
    } catch {
        button.textContent = "Can't copy";
    }

    setTimeout(() => button.textContent = "LaTeX", 1200);
}




window.addEventListener("DOMContentLoaded", () => {
    const tip = document.createElement("div");
    tip.id = "tooltip";
    tip.setAttribute("role", "tooltip");
    document.body.append(tip);

    document.querySelectorAll(".term").forEach(term => term.tabIndex = 0); // so the keyboard gets there too
    document.addEventListener("mouseover", showTermTip);
    document.addEventListener("mouseout", hideTermTip);
    document.addEventListener("focusin", showTermTip);
    document.addEventListener("focusout", hideTermTip);


    // The matrices get redrawn all the time, so listen on the document instead of every button
    document.addEventListener("click", event => {
        const button = event.target.closest(".copyLatexButton");
        if (button) {
            copyLatex(button);
        }
    });


    // Only IK has the error chart
    const chart = document.getElementById("errorChart");
    if (chart) {
        chart.addEventListener("mousemove", event => {
            const text = getChartTip(event.offsetX, chart.clientWidth);
            if (text != "") {
                showTip(text, event.clientX + 14, event.clientY + 14);
            }
        });
        chart.addEventListener("mouseleave", hideTip);
    }
});
