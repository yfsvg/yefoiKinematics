let allJointsUI = [[30, 2]];
let jointsNow = 0;
let fk = true; // false means using ik
let panX = 0, panY = 0, zoom = 1; // viewport offset + zoom, global so the canvas code can use them

let relative = true, bounded = false;

let jointTypes = []; // "rotational" or "prismatic" for each joint, same order as the joint list

let jointColorsInOrder = [
    "rgba(248, 47, 47, 1)",
    "rgba(47, 154, 248, 1)",
    "rgba(47, 248, 64, 1)",
    "rgb(255, 230, 0)",
    "rgba(213, 61, 243, 1)",
    "rgba(255, 130, 30, 1)"
];

let transparentJointColorsInOrder = [
    "rgba(248, 47, 47, 0.4)",
    "rgba(47, 154, 248, 0.4)",
    "rgba(47, 248, 64, 0.4)",
    "rgba(255, 230, 0, 0.4)",
    "rgba(213, 61, 243, 0.4)",
    "rgba(255, 130, 30, 0.4)"
];

const lineColor = "black"; // outlines of the robot on the canvas



// Should I expand this project to be a general kinematics sim?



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
                <input type="range" min="-180" max="180" step="1" value="30" id="sliderInputJointTheta${jointIndex}">
                <span class="numberInput thetaInput"><input type="number" class="num" value="30" step="1" id="numberInputJointTheta${jointIndex}"><span class="unit" aria-hidden="true">°</span></span>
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
        draw();
    });
    jointList.addEventListener("change", (event) => {
        const box = event.target;
        if (box.type !== "number") return;


        if (box.id.startsWith("numberInputJointTheta")) {
            box.value = Math.min(180, Math.max(-180, box.value)); // an emptied box becomes 0
        }

        if (box.id.startsWith("numberInputJointLength")) {
            box.value = Math.min(5, Math.max(0, box.value));
        }

        if (box.id.startsWith("numberInputJointLimit")) {
            box.value = Math.min(5, Math.max(0.2, box.value));
        }
        box.closest(".jointParameter").querySelector("input[type=range]").value = box.value;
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
        if (jointsNow == 6) {
            return
        }
        addJointToList(jointList);
        jointsNow++;
        draw();
    });

    removeJointButton.addEventListener("click", () => {
        if (jointsNow == 0) {
            return
        }
        jointsNow--;
        jointTypes.length = jointsNow;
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
        draw();
    });

    // Either analysis dropdown changing just redraws, draw() refreshes the analysis box too
    ["jointAnalysisSelect", "analysisTypeSelect"].forEach(id => document.getElementById(id)?.addEventListener("change", draw));
    

    // Giving UI boxes collapsability
    document.addEventListener('click', e => e.target.closest('.sectionTitle')?.parentElement.classList.toggle('collapsed'));















    // Zooming and panning while adjusting ground line
    const viewport = document.querySelector(".viewport")
    const groundLine = viewport.querySelector(".groundLine")

    const gridSizes = [200, 200, 40, 40];

    let dragging = false;
    let lastPointerX = 0;
    let lastPointerY = 0;


    groundLine.style.bottom = "auto"

    // The left bar is solid, so start with the robot centered in the space next to it
    panX = document.querySelector(".sidebar").offsetWidth / 2;


    function updateViewArea() {
        const width = window.innerWidth;
        const height = window.innerHeight;

        viewport.style.backgroundSize = gridSizes.map(size => `${size * zoom}px ${size * zoom}px`).join(", ");
        viewport.style.backgroundPosition = gridSizes.map(size => `${width / 2 + panX}px ${height / 2 + (height * 0.22 - size) * zoom + panY}px`).join(", ");
        groundLine.style.top = `${height / 2 + height * 0.22 * zoom + panY}px`;
    }
    



    viewport.addEventListener("wheel", e => {
        // Necessary to prevent native browser scrolling behavior with the scroll line and stuff
        e.preventDefault();

        const newZoom = Math.min(5, Math.max(0.2, zoom * Math.exp(-e.deltaY * 0.001)));
        const factor = newZoom / zoom;
        panX = (e.clientX - window.innerWidth / 2) * (1 - factor) + panX * factor;
        panY = (e.clientY - window.innerHeight / 2) * (1 - factor) + panY * factor;
        zoom = newZoom;

        updateViewArea();
        draw();
        
    }, { passive: false }); // ^^

    viewport.addEventListener("pointerdown", e => {
        if (e.button != 0) {
            return
        }
        dragging = true;
        lastPointerX = e.clientX;
        lastPointerY = e.clientY;
        viewport.setPointerCapture(e.pointerId);

        viewport.classList.add("dragging");
    });

    

    viewport.addEventListener("pointermove", e => {
        if (!dragging) {
            return
        }
        panX += e.clientX - lastPointerX;
        panY += e.clientY - lastPointerY;
        lastPointerX = e.clientX;
        lastPointerY = e.clientY;

        updateViewArea();
        draw()

    });


    ["pointerup", "pointercancel"].forEach(eventName => viewport.addEventListener(eventName, () => {
        dragging = false;
        viewport.classList.remove("dragging");
    }));
    window.addEventListener("resize", updateViewArea);
    updateViewArea();

});


// Toggling on and off the relative and absolute bounded/unbounded
function relativeToggle(t) {
    relative = t;
    if (t) {
        document.getElementById("relativeAngleOption").classList.add("chosen");
        document.getElementById("absoluteAngleOption").classList.remove("chosen");
    } else {
        document.getElementById("absoluteAngleOption").classList.add("chosen");
        document.getElementById("relativeAngleOption").classList.remove("chosen");
    }

    draw();
    
}

function boundedToggle(t) {
    bounded = t;
    if (t) {
        document.getElementById("boundedYesOption").classList.add("chosen");
        document.getElementById("boundedNoOption").classList.remove("chosen");
    } else {
        document.getElementById("boundedNoOption").classList.add("chosen");
        document.getElementById("boundedYesOption").classList.remove("chosen");
    }

    draw();
}













// Drawing the robot
let canvas, c;
window.addEventListener("DOMContentLoaded", () => {
    canvas = document.getElementById("scene");
    c = canvas.getContext('2d');

    function resizeCanvas() {
        const dpr = window.devicePixelRatio || 1;
        canvas.width = Math.round(canvas.clientWidth * dpr);
        canvas.height = Math.round(canvas.clientHeight * dpr);
        c.setTransform(dpr, 0, 0, dpr, 0, 0);

        draw();
    }

    window.addEventListener("resize", resizeCanvas);
    resizeCanvas();
})

function getData() {
    // Data format: [[Joint angle, joint length] ... ]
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




function draw() {
    c.clearRect(0, 0, canvas.clientWidth, canvas.clientHeight);
    const originX = canvas.clientWidth / 2 + panX;
    const originY = canvas.clientHeight / 2 + canvas.clientHeight * 0.22 * zoom + panY;
    // Progressive variables keep track of where the last joint point. 
    let angle = 0, progressiveX = originX, progressiveY = originY;

    const allJointsData = getData();

    // Local coordinate frames analysis draws the selected joint's frame on top of the robot
    const showFrames = document.getElementById("analysisTypeSelect").value == "frames";
    const analysisJoint = parseInt(document.getElementById("jointAnalysisSelect").value);
    let analysisFrame = null;
    const labelPoints = []; // screen position of every joint's pivot, for the floating labels
    
    
    // Draw joints and rotation points
    for (let i = 0; i < jointsNow; i++) {
        const lastAngle = angle;
        const prismatic = jointTypes[i] == "prismatic";
        // Adding every joint together
        const previousAngle = relative ? angle : 0;
        angle = previousAngle + parseFloat(allJointsData[i][0]) * Math.PI / 180;

        // Special trick with rendering, if its prismatic
        if (prismatic) {
            angle = lastAngle;
        }

        const limit = parseFloat(allJointsData[i][2]);
        if (prismatic) {
            let extension = Math.min(parseFloat(allJointsData[i][1]), limit); //clamp

            // Bounded can't rotate a prismatic joint so it shortens the extension instead
            if (bounded && Math.sin(angle) < 0) {
                const maxExtension = Math.floor((originY - progressiveY) / (-Math.sin(angle) * 100 * zoom) * 10) / 10;
                extension = Math.max(0, Math.min(extension, maxExtension));
            }

            if (extension != parseFloat(allJointsData[i][1])) {
                allJointsData[i][1] = extension;
                document.getElementById(`numberInputJointLength${i}`).value = extension.toFixed(1);
                document.getElementById(`sliderInputJointLength${i}`).value = extension;
            }
        }

        const length = parseFloat(allJointsData[i][1]) * 100 * zoom; // 100px per length unit

        // Bounded adjusts all of the 
        if (bounded) {
            const minSin = (progressiveY - originY) / length; // always go with the lowest sin(angle) that stays above ground
            if (minSin > -1 && Math.sin(angle) < minSin) {
                const limit = Math.asin(minSin);

                angle = Math.cos(angle) >= 0 ? limit : Math.PI - limit; // snap to the nearer edge + correct with ui
                const theta = Math.round(((((angle - previousAngle) * 180 / Math.PI) % 360) + 540) % 360 - 180);
                document.getElementById(`numberInputJointTheta${i}`).value = theta;
                document.getElementById(`sliderInputJointTheta${i}`).value = theta;
            }
        }
        if (prismatic) {
            angle = lastAngle; // safety net in case the bounded snap above ever catches a prismatic joint
        }

        const nextX = progressiveX + Math.cos(angle) * length;
        const nextY = progressiveY - Math.sin(angle) * length;

        c.beginPath();
        c.moveTo(progressiveX, progressiveY);
        c.lineTo(nextX, nextY);
        c.lineWidth = 3;
        c.strokeStyle = lineColor;
        c.stroke();

        // darw prsimatic sleeve (behind)
        if (prismatic) {
            const sleeveLength = limit * 100 * zoom;
            const sleeveWidth = 20 * zoom;

            c.save();
            c.translate(progressiveX, progressiveY);
            c.rotate(-angle);

            c.beginPath();
            c.rect(0, -sleeveWidth / 2, sleeveLength, sleeveWidth);
            c.strokeStyle = transparentJointColorsInOrder[i];
            c.lineWidth = 2;
            c.stroke();

            c.restore();
        }

        if (i == analysisJoint) {
            analysisFrame = { x: nextX, y: nextY, angle: angle };
        }
        
        labelPoints.push({ x: progressiveX, y: progressiveY });
        progressiveX = nextX; progressiveY = nextY;
    }

    //
    c.lineWidth = 3;
    c.strokeStyle = lineColor;
    c.fillStyle = "rgba(255, 255, 255, 0.75)";

    // Base
    c.beginPath();
    c.arc(originX, originY, 100 * zoom, 0, Math.PI, true);
    c.closePath();
    c.fill();
    c.stroke();

    // Joint circles (joint 1 sits in the base so it doesn't need one)
    labelPoints.slice(1).forEach(point => {
        c.beginPath();
        c.arc(point.x, point.y, 50 * zoom, 0, 2 * Math.PI);
        c.fill();
        c.stroke();
    });

    // Gripper at the end of the last joint: a circle with a slot cut out of the front, drawn as one outline
    // Maybe consider not using the grip mechanism for this project, will be hard to implement in 3D + not super necessary. Cosnider later?

    if (jointsNow > 0) {
        const gripperRadius = 50 * zoom;
        const gripWidth = 30 * zoom;
        const slotAngle = Math.asin(gripWidth / 2 / gripperRadius); // where the slot meets the circle

        c.save();
        c.translate(progressiveX, progressiveY);
        c.rotate(-angle);

        c.beginPath();
        c.arc(0, 0, gripperRadius, slotAngle, 2 * Math.PI - slotAngle);
        c.lineTo(0, -gripWidth / 2);
        c.lineTo(0, gripWidth / 2);
        c.closePath();
        c.fillStyle = jointColorsInOrder[jointsNow - 1];
        c.fill();
        c.stroke();


        c.restore();
    }




    // Colored dot + ring on every joint's pivot
    labelPoints.forEach((point, i) => {
        c.beginPath();
        c.arc(point.x, point.y, 20 * zoom, 0, 2 * Math.PI);
        c.fillStyle = jointColorsInOrder[i];
        c.fill();

        c.beginPath();
        c.arc(point.x, point.y, 27 * zoom, 0, 2 * Math.PI);
        c.lineWidth = 2;
        c.strokeStyle = transparentJointColorsInOrder[i];
        c.stroke();
    });

    if (showFrames && analysisFrame) {
        drawFrameAxes(originX, originY, 0, "0");
        drawFrameAxes(analysisFrame.x, analysisFrame.y, analysisFrame.angle, `${analysisJoint + 1}`);
    }

    // Every readout refreshes here, so sliders, toggles and joint types all keep them up to date
    updateEndEffectorReadout();
    updatePJPT();
    updateJointAnalysis();
    updateCanvasLabels(labelPoints, { x: progressiveX, y: progressiveY });
}



// theta is the last joint's own angle, phi is the total angle the end affector points at
function updateEndEffectorReadout() {
    const last = getJointFrames().at(-1) ?? { x: 0, y: 0, theta: 0, phi: 0 };

    document.getElementById("endEffectorX").textContent = formatNumber(last.x);
    document.getElementById("endEffectorY").textContent = formatNumber(last.y);
    document.getElementById("endEffectorTheta").textContent = last.theta.toFixed(1) + "°";
    document.getElementById("endEffectorPhi").textContent = last.phi.toFixed(1) + "°";
}









// "PJPT" is slang for "Per-joint parameter tables"
function updatePJPT() {
    const table = document.getElementById("perJointParameterTable");
    const allJointsData = getData();

    table.style.tableLayout = "fixed";

    const rowCells = {
        index: [],
        type: [],
        relativeAngle: [],
        absoluteAngle: [],
        length: [],
        position: []
    };
    let headerCells = "<th></th>";

    // Make it so that when there are no joints it goes back to the html placeholder using hyphen
    if (jointsNow == 0) {
        headerCells += `
            <th style="opacity: 1;">
                <span class="pjptJointIcon" style="display: inline-block; background-color: ${jointColorsInOrder[0]};"></span>
                Joint 1
            </th>`;

        Object.values(rowCells).forEach(cells => cells.push("-"));

    } else {
        // Same progressive total system to calculate
        let previousAngle = 0;
        let x = 0, y = 0;

        for (let i = 0; i < jointsNow; i++) {
            const isPrismatic = jointTypes[i] == "prismatic";
            const inputAngle = parseFloat(allJointsData[i][0]);
            const length = parseFloat(allJointsData[i][1]);

            let absoluteAngle;
            if (isPrismatic) {
                absoluteAngle = previousAngle;
            } else if (relative) {
                absoluteAngle = previousAngle + inputAngle;
            } else {
                absoluteAngle = inputAngle;
            }
            const relativeAngle = absoluteAngle - previousAngle;

            // Move to the end of this joint
            const radians = absoluteAngle * Math.PI / 180;
            x += length * Math.cos(radians);
            y += length * Math.sin(radians);

            previousAngle = absoluteAngle;



            // Build this joint's column
            headerCells += `
                <th style="opacity: 1;">
                    <span class="pjptJointIcon" style="display: inline-block; background-color: ${jointColorsInOrder[i]};"></span>
                    Joint ${i + 1}
                </th>`;


            rowCells.index.push(i + 1)
            if (isPrismatic) {
                rowCells.type.push("P")
            } else {
                rowCells.type.push("R")
            }
            rowCells.relativeAngle.push(relativeAngle.toFixed(0) + "°")
            rowCells.absoluteAngle.push(absoluteAngle.toFixed(0) + "°")
        
            rowCells.length.push(length.toFixed(1))
            rowCells.position.push(`${x.toFixed(2)}, ${y.toFixed(2)}`)

        }
    }

    
    // Write headers and body rows
    table.tHead.rows[0].innerHTML = headerCells;
    const bodyRows = table.tBodies[0].rows;


    Object.values(rowCells).forEach((cells, i) => {
        bodyRows[i].innerHTML =
            `<td class="tableStart">${bodyRows[i].cells[0].textContent}</td>` +
            cells.map(value => `<td>${value}</td>`).join("");
    });
}





// In-depth joint analysis
function getJointFrames() {
    const allJointsData = getData();
    const frames = [];
    let phi = 0, x = 0, y = 0;

    
    for (let i = 0; i < jointsNow; i++) {
        const prismatic = jointTypes[i] == "prismatic";
        const inputAngle = parseFloat(allJointsData[i][0]);
        const length = parseFloat(allJointsData[i][1]);
        const previousPhi = phi;


        if (!prismatic) {
            phi = relative ? phi + inputAngle : inputAngle;

        }
        
        const radians = phi * Math.PI / 180;
        x += length * Math.cos(radians);
        y += length * Math.sin(radians);
            
        frames.push({ prismatic, theta: phi - previousPhi, phi, length, x, y });
        
    }
    
    return frames;
}







// 2 decimals provide as 2 decimans, even if integer (Fix)
function formatNumber(n) {
    return (Math.abs(n) < 0.005 ? 0 : n).toFixed(2);
}


// 3x3 matrix as a grid with brackets formatting process for numbers and stringsf
function matrixHTML(rows) {
    const cells = rows.flat().map(v => `<span>${typeof v == "number" ? formatNumber(v) : v}</span>`);
    return `<div class="analysisMatrix">${cells.join("")}</div>`;

}







function updateJointAnalysis() {
    const output = document.getElementById("jointAnalysisOutput");
    if (!output) {
        return;
    }

    const type = document.getElementById("analysisTypeSelect").value;
    const frames = getJointFrames();
    
    const i = Math.min(parseInt(document.getElementById("jointAnalysisSelect").value), frames.length - 1);
    
    if (type == "none" || isNaN(i) || i < 0) {
        output.innerHTML = "";
        return;
    }

    const frame = frames[i];
    const n = i + 1;
    const cosPhi = Math.cos(frame.phi * Math.PI / 180);
    const sinPhi = Math.sin(frame.phi * Math.PI / 180);
    let html = "";
    
    
    if (type == "matrix") {
        html = `
            <p class="smallLabel">T<sub>0</sub><sup>${n}</sup>: base frame → end of joint ${n}</p>
            ${matrixHTML([[cosPhi, -sinPhi, frame.x], [sinPhi, cosPhi, frame.y], [0, 0, 1]])}
            <p class="smallLabel">Rotation φ<sub>${n}</sub> = ${frame.phi.toFixed(1)}°, translation (${formatNumber(frame.x)}, ${formatNumber(frame.y)})</p>
        `;
    }


    if (type == "perJoint") {
        // Only this joint's step, frame n-1 into frame n
        const cosTheta = Math.cos(frame.theta * Math.PI / 180);
        const sinTheta = Math.sin(frame.theta * Math.PI / 180);
            
        const symbolic = frame.prismatic
            ? [["1", "0", `d<sub>${n}</sub>`], ["0", "1", "0"], ["0", "0", "1"]]
            : [["cos θ", "−sin θ", "L cos θ"], ["sin θ", "cos θ", "L sin θ"], ["0", "0", "1"]];


        html = `
            <p class="smallLabel">T<sub>${n - 1}</sub><sup>${n}</sup> = ${frame.prismatic ? `Trans(d<sub>${n}</sub>, 0), prismatic` : `Rot(θ<sub>${n}</sub>) · Trans(L<sub>${n}</sub>, 0)`}</p>
            ${matrixHTML(symbolic)}
            <p class="smallLabel">With θ<sub>${n}</sub> = ${frame.theta.toFixed(1)}°, ${frame.prismatic ? "d" : "L"}<sub>${n}</sub> = ${frame.length.toFixed(2)}</p>
            ${matrixHTML([[cosTheta, -sinTheta, frame.length * cosTheta], [sinTheta, cosTheta, frame.length * sinTheta], [0, 0, 1]])}
        `;
    }






    if (type == "frames") {
        // The axes of frame n written in base coordinates, also drawn on the canvas
        html = `
            <p class="smallLabel">Frame ${n} sits at the end of joint ${n} (drawn on the canvas)</p>
            <div class="analysisEquation">

                origin = (${formatNumber(frame.x)}, ${formatNumber(frame.y)})<br>
                x̂<sub>${n}</sub> = (cos φ, sin φ) = (${formatNumber(cosPhi)}, ${formatNumber(sinPhi)})<br>
                ŷ<sub>${n}</sub> = (−sin φ, cos φ) = (${formatNumber(-sinPhi)}, ${formatNumber(cosPhi)})<br>
                φ<sub>${n}</sub> = ${frame.phi.toFixed(1)}°
            </div>
        `;
    }


    if (type == "equations") {
        // Angle of every link up to n, then x and y as sums of the link vectors
        const used = frames.slice(0, n);

        const angleLines = used.map((f, k) => {
            let rule;
            if (f.prismatic) {
                rule = k == 0 ? "0" : `φ<sub>${k}</sub>`;

                
            } else if (relative) {
                rule = k == 0 ? `θ<sub>1</sub>` : `φ<sub>${k}</sub> + θ<sub>${k + 1}</sub>`;
            } else {
                rule = `θ<sub>${k + 1}</sub>`;
            }
            return `φ<sub>${k + 1}</sub> = ${rule} = ${f.phi.toFixed(1)}°`;
        });

        const symbolicSum = trig => used.map((f, k) => `L<sub>${k + 1}</sub> ${trig} φ<sub>${k + 1}</sub>`).join(" + ");
        const numericSum = trig => used.map(f => `${f.length.toFixed(2)}·${trig}(${f.phi.toFixed(1)}°)`).join(" + ");

        html = `
            <div class="analysisEquation">${angleLines.join("<br>")}</div>
            <div class="analysisEquation">
                x<sub>${n}</sub> = ${symbolicSum("cos")}<br>
                &nbsp;&nbsp;&nbsp;= ${numericSum("cos")}<br>
                &nbsp;&nbsp;&nbsp;= ${formatNumber(frame.x)}
            </div>
            <div class="analysisEquation">
                y<sub>${n}</sub> = ${symbolicSum("sin")}<br>
                &nbsp;&nbsp;&nbsp;= ${numericSum("sin")}<br>
                &nbsp;&nbsp;&nbsp;= ${formatNumber(frame.y)}
            </div>


        `;
    }

    output.innerHTML = html;
}




// Draws a small x (red) / y (green) axis pair, canvas y points down so sin gets flipped
function drawFrameAxes(x, y, angle, label) {
    const size = 60 * zoom;
    const axes = [
        [angle, "rgba(200, 20, 20, 1)", "x"],
        [angle + Math.PI / 2, "rgba(0, 130, 40, 1)", "y"]
    ];

    axes.forEach(([axisAngle, color, name]) => {
        const endX = x + Math.cos(axisAngle) * size;
        const endY = y - Math.sin(axisAngle) * size;

        c.beginPath();
        c.moveTo(x, y);
        c.lineTo(endX, endY);
        c.strokeStyle = color;
        c.lineWidth = 2;
        c.stroke();

        c.fillStyle = color;
        c.font = "12px 'Source Code Pro'";
        c.fillText(name + label, endX + 4, endY - 4);
    });
}












// Floating labels on the canvas as pjpt replacements largely
// Basic joint data is always visible, hovering shows that joint's PJPT column + the analysis button


// label over links, position to side
function labelPosition(path, i) {
    const point = path[i];
    let awayX = 0, awayY = 1; // joint 1 goes straight down, under the base


    if (i > 0) {
        const before = Math.atan2(point.y - path[i - 1].y, point.x - path[i - 1].x);
        awayX = Math.cos(before);
        awayY = Math.sin(before);

        if (i < path.length - 1) {
            //middle joints have two links, so point away from both of them
            const after = Math.atan2(path[i + 1].y - point.y, path[i + 1].x - point.x);
            const sumX = awayX - Math.cos(after);
            const sumY = awayY - Math.sin(after);
            const size = Math.hypot(sumX, sumY);


            if (size > 0.01) {
                [awayX, awayY] =  [sumX / size, sumY / size]
            } else {
                [awayY, awayX] = [awayY, -awayX];
            }
        }


    }



    const circRadius = (i == 0 ? 27 : 50) * zoom + Math.abs(awayX) * 55 + Math.abs(awayY) * 30 + 8;
    
    return `transform: translate(${point.x + awayX * circRadius}px, ${point.y + awayY * circRadius}px) translate(-50%, -50%);`;
}





function updateCanvasLabels(points, end) {
    const container = document.getElementById("canvasLabels");
    if (!container) return;

    const frames = getJointFrames();
    if (frames.length == 0) {
        container.innerHTML = "";
        return;
    }

    const path = [...points, end];

    const labels = frames.map((frame, i) => `
        <div class="canvasLabel" style="${labelPosition(path, i)}">
            <div class="canvasLabelTitle"><span class="dot" style="background-color: ${jointColorsInOrder[i]};"></span>Joint ${i + 1}</div>
            θ ${frame.theta.toFixed(0)}° · L ${frame.length.toFixed(1)}

            <div class="canvasLabelDetails">
                Type: ${frame.prismatic ? "Prismatic" : "Rotational"}<br>
                θ<sub>${i + 1}</sub> (rel): ${frame.theta.toFixed(0)}°<br>
                θ<sub>${i + 1}</sub> (abs): ${frame.phi.toFixed(0)}°<br>
                L<sub>${i + 1}</sub>: ${frame.length.toFixed(2)}<br>
                End: (${formatNumber(frame.x)}, ${formatNumber(frame.y)})
                <button onclick="openJointAnalysis(${i})">In-depth analysis</button>
            </div>
        </div>
    `);


    const last = frames[frames.length - 1];
    labels.push(`
        <div class="canvasLabel" style="${labelPosition(path, path.length - 1)}">
            <div class="canvasLabelTitle">End effector</div>
            x ${formatNumber(last.x)} · y ${formatNumber(last.y)}<br>
            φ ${last.phi.toFixed(1)}°
        </div>
    `);

    container.innerHTML = labels.join("");
}




// Analysis button on a label: pick that joint, default to the matrix view, pull up the right sidebar
function openJointAnalysis(jointIndex) {
    document.getElementById("jointAnalysisSelect").value = jointIndex;

    const typeSelect = document.getElementById("analysisTypeSelect");
    if (typeSelect.value == "none") {
        typeSelect.value = "matrix";
    }

    setRightSidebarOpen(true);
    draw();
    
}



function setRightSidebarOpen(open) {
    document.getElementById("rightSidebar").classList.toggle("closed", !open);

    const toggle = document.getElementById("rightSidebarToggle");
    toggle.setAttribute("aria-expanded", open);
    toggle.title = open ? "Collapse resultant data" : "Show resultant data";
}



// The tab on the edge of the right sidebar
function toggleRightSidebar() {
    setRightSidebarOpen(document.getElementById("rightSidebar").classList.contains("closed"));
}