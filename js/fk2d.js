// In this 




// Getting data must come from this file, since the parameters are going to be unique.
// Give all parameter data into a list
// Give list to shared2d.js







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
        if (box.id.startsWith("numberInputJointLength") && bounded) {
            box.value = Math.min(5, Math.max(0, box.value));
        }
        if (box.id.startsWith("numberInputJointLimit")  && bounded) {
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
// NOTE: + bounded these are both in html rather than 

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




