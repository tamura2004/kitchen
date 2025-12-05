// Simulation Configuration
const config = {
    tables: 4,
    waiters: 2,
    cooks: 2,
    cashiers: 1,
    arrivalRate: 3,
    eatingTime: 10,
    orderTime: 6,
    cookTime: 18,
    paymentTime: 12,
    speed: 1
};

// Simulation State
let simTime = 0;
let running = false;
let customers = [];
let nextCustomerId = 1;
let nextArrivalTime = 0;
let lastFrameTime = 0;

// Resources
let tables = [];
let waiters = [];
let cooks = [];
let cashiers = [];
let waitingQueue = [];
let orderQueue = [];
let cookingQueue = [];
let foodReadyQueue = [];
let paymentQueue = [];

// Statistics
const stats = {
    totalCustomers: 0,
    servedCustomers: 0,
    totalWaitTime: 0,
    totalSystemTime: 0,
    tableOccupiedTime: 0,
    waiterBusyTime: 0,
    kitchenBusyTime: 0,
    cashierBusyTime: 0
};

// Customer States
const CustomerState = {
    WAITING: 'waiting',
    SEATED: 'seated',
    ORDERING: 'ordering',
    WAITING_FOR_FOOD: 'waiting_for_food',
    EATING: 'eating',
    WAITING_FOR_PAYMENT: 'waiting_for_payment',
    PAYING: 'paying',
    LEAVING: 'leaving'
};

// Canvas Setup
const canvas = document.getElementById('canvas');
const ctx = canvas.getContext('2d');

function resizeCanvas() {
    const rect = canvas.getBoundingClientRect();
    canvas.width = rect.width;
    canvas.height = 600;
}
resizeCanvas();
window.addEventListener('resize', resizeCanvas);

function tablePosition(tableId) {
    const x = 350 + (tableId % 5) * 80;
    const y = 180 + Math.floor(tableId / 5) * 80;
    return { x, y };
}

function waiterPosition(waiterId) {
    const x = 450 + waiterId * 30;
    const y = 470;
    return { x, y };
}

// Initialize Resources
function initializeResources() {
    tables = Array(config.tables).fill(null).map((_, i) => ({
        id: i,
        occupied: false,
        customer: null
    }));

    waiters = Array(config.waiters).fill(null).map((_, i) => {
        const { x, y } = waiterPosition(i);
        return {
            id: i,
            busy: false,
            task: null,
            x: x,
            y: y,
            targetX: x,
            targetY: y,
            homeX: x,
            homeY: y,
            moveSpeed: 200
        };
    });

    cooks = Array(config.cooks).fill(null).map((_, i) => ({
        id: i,
        busy: false,
        task: null,
        timeRemaining: 0
    }));

    cashiers = Array(config.cashiers).fill(null).map((_, i) => ({
        id: i,
        busy: false,
        customer: null,
        timeRemaining: 0
    }));
}

// Customer Class
class Customer {
    constructor(id, arrivalTime) {
        this.id = id;
        this.arrivalTime = arrivalTime;
        this.state = CustomerState.WAITING;
        this.table = null;
        this.waiter = null;
        this.seatedTime = null;
        this.orderTime = null;
        this.foodReadyTime = null;
        this.eatingStartTime = null;
        this.eatingEndTime = null;
        this.paymentStartTime = null;
        this.leaveTime = null;
        this.x = 50;
        this.y = 300;
        this.targetX = 50;
        this.targetY = 300;
        this.moveSpeed = 150; // pixels per second
    }

    updatePosition(dt) {
        const dx = this.targetX - this.x;
        const dy = this.targetY - this.y;
        const distance = Math.sqrt(dx * dx + dy * dy);

        if (distance > 1) {
            const moveDistance = Math.min(this.moveSpeed * dt, distance);
            this.x += (dx / distance) * moveDistance;
            this.y += (dy / distance) * moveDistance;
        } else {
            this.x = this.targetX;
            this.y = this.targetY;
        }
    }

    setTarget(x, y) {
        this.targetX = x;
        this.targetY = y;
    }

    getWaitTime() {
        if (this.seatedTime) {
            return this.seatedTime - this.arrivalTime;
        }
        return simTime - this.arrivalTime;
    }

    getTotalTime() {
        if (this.leaveTime) {
            return this.leaveTime - this.arrivalTime;
        }
        return simTime - this.arrivalTime;
    }
}

// Simulation Logic
function update(deltaTime) {
    if (!running) return;

    const dt = deltaTime * config.speed;
    simTime += dt;

    // Generate new customers
    if (simTime >= nextArrivalTime) {
        const customer = new Customer(nextCustomerId++, simTime);
        waitingQueue.push(customer);
        customer.setTarget(125, 150 + (waitingQueue.length - 1) * 30);
        customers.push(customer);
        stats.totalCustomers++;
        nextArrivalTime = simTime + config.arrivalRate + (Math.random() - 0.5) * 2;
    }

    // Update customer positions
    customers.forEach(customer => {
        customer.updatePosition(dt);
    });

    // Update waiter positions
    waiters.forEach(waiter => {
        const dx = waiter.targetX - waiter.x;
        const dy = waiter.targetY - waiter.y;
        const distance = Math.sqrt(dx * dx + dy * dy);

        if (distance > 1) {
            const moveDistance = Math.min(waiter.moveSpeed * dt, distance);
            waiter.x += (dx / distance) * moveDistance;
            waiter.y += (dy / distance) * moveDistance;
        } else {
            waiter.x = waiter.targetX;
            waiter.y = waiter.targetY;
        }
    });

    // Process customers
    customers.forEach(customer => {
        switch (customer.state) {
            case CustomerState.WAITING:
                // Try to seat customer
                const freeTable = tables.find(t => !t.occupied);
                if (freeTable) {
                    freeTable.occupied = true;
                    freeTable.customer = customer;
                    customer.table = freeTable;
                    customer.state = CustomerState.SEATED;
                    customer.seatedTime = simTime;
                    const { x: tableX, y: tableY } = tablePosition(freeTable.id);
                    customer.setTarget(tableX, tableY);

                    // Remove from waiting queue
                    const idx = waitingQueue.indexOf(customer);
                    if (idx > -1) {
                        waitingQueue.splice(idx, 1);
                        // Reposition remaining customers in queue
                        waitingQueue.forEach((c, i) => {
                            c.setTarget(125, 150 + i * 30);
                        });
                    }
                } else {
                    if (!waitingQueue.includes(customer)) {
                        waitingQueue.push(customer);
                        customer.setTarget(125, 150 + (waitingQueue.length - 1) * 30);
                    }
                }
                break;

            case CustomerState.SEATED:
                // Wait for waiter to take order
                const freeWaiter = waiters.find(w => !w.busy);
                if (freeWaiter) {
                    freeWaiter.busy = true;
                    freeWaiter.task = {
                        type: 'takeOrder',
                        customer: customer,
                        timeRemaining: config.orderTime,
                        movingToCustomer: true
                    };
                    // Move waiter to customer
                    freeWaiter.targetX = customer.targetX + 30;
                    freeWaiter.targetY = customer.targetY;
                    customer.state = CustomerState.ORDERING;
                    customer.waiter = freeWaiter;
                    customer.orderTime = simTime;
                }
                break;

            case CustomerState.ORDERING:
                // Waiter is taking order
                if (customer.waiter && customer.waiter.task) {
                    // Wait for waiter to reach customer
                    const waiter = customer.waiter;
                    const atCustomer = Math.abs(waiter.x - waiter.targetX) < 2 &&
                                     Math.abs(waiter.y - waiter.targetY) < 2;

                    if (atCustomer && waiter.task.movingToCustomer) {
                        waiter.task.movingToCustomer = false;
                    }

                    if (!waiter.task.movingToCustomer) {
                        customer.waiter.task.timeRemaining -= dt;
                        if (customer.waiter.task.timeRemaining <= 0) {
                            // Send waiter back to home position
                            waiter.targetX = waiter.homeX;
                            waiter.targetY = waiter.homeY;
                            customer.waiter.busy = false;
                            customer.waiter.task = null;
                            customer.state = CustomerState.WAITING_FOR_FOOD;
                            orderQueue.push(customer);
                        }
                    }
                }
                break;

            case CustomerState.WAITING_FOR_FOOD:
                // Food is being prepared
                break;

            case CustomerState.EATING:
                // Customer is eating
                if (simTime >= customer.eatingEndTime) {
                    customer.state = CustomerState.WAITING_FOR_PAYMENT;
                    // Free table when customer leaves for payment
                    if (customer.table) {
                        customer.table.occupied = false;
                        customer.table.customer = null;
                        customer.table = null;
                    }
                    // Move to cashier waiting area
                    const queuePosition = paymentQueue.length;
                    customer.setTarget(800, 150 + queuePosition * 30);
                    paymentQueue.push(customer);
                }
                break;

            case CustomerState.WAITING_FOR_PAYMENT:
                // Waiting for cashier
                break;

            case CustomerState.PAYING:
                // Payment is being processed
                break;

            case CustomerState.LEAVING:
                // Customer leaves - move off screen
                customer.setTarget(950, customer.y);
                break;
        }
    });

    // Process cooks
    cooks.forEach(cook => {
        if (!cook.busy && orderQueue.length > 0) {
            const customer = orderQueue.shift();
            cook.busy = true;
            cook.task = customer;
            cook.timeRemaining = config.cookTime;
            cookingQueue.push(customer);
        }

        if (cook.busy) {
            cook.timeRemaining -= dt;
            if (cook.timeRemaining <= 0) {
                const customer = cook.task;
                cook.busy = false;
                cook.task = null;

                // Food ready, move to foodReadyQueue
                customer.foodReadyTime = simTime;
                const idx = cookingQueue.indexOf(customer);
                if (idx > -1) cookingQueue.splice(idx, 1);
                foodReadyQueue.push(customer);
            }
        }
    });

    // Assign free waiters to deliver ready food
    waiters.forEach(waiter => {
        if (!waiter.busy && foodReadyQueue.length > 0) {
            const customer = foodReadyQueue.shift();
            waiter.busy = true;
            waiter.task = {
                type: 'deliverFood',
                customer: customer,
                movingToCustomer: true
            };
            // Move waiter to customer table
            waiter.targetX = customer.targetX + 30;
            waiter.targetY = customer.targetY;
        }
    });

    // Process waiters delivering food
    waiters.forEach(waiter => {
        if (waiter.task && waiter.task.type === 'deliverFood') {
            const atCustomer = Math.abs(waiter.x - waiter.targetX) < 2 &&
                             Math.abs(waiter.y - waiter.targetY) < 2;

            if (atCustomer && waiter.task.movingToCustomer) {
                waiter.task.movingToCustomer = false;
                // Start eating
                const customer = waiter.task.customer;
                customer.state = CustomerState.EATING;
                customer.eatingStartTime = simTime;
                customer.eatingEndTime = simTime + config.eatingTime;

                // Send waiter back home
                waiter.targetX = waiter.homeX;
                waiter.targetY = waiter.homeY;
                waiter.busy = false;
                waiter.task = null;
            }
        }
    });

    // Process cashiers
    cashiers.forEach((cashier, i) => {
        if (!cashier.busy && paymentQueue.length > 0) {
            const customer = paymentQueue.shift();
            cashier.busy = true;
            cashier.customer = customer;
            cashier.timeRemaining = config.paymentTime;
            customer.state = CustomerState.PAYING;
            customer.paymentStartTime = simTime;
            const cashierY = 250 + i * 80;
            customer.setTarget(870, cashierY);

            // Reposition remaining customers in payment queue
            paymentQueue.forEach((c, idx) => {
                c.setTarget(800, 150 + idx * 30);
            });
        }

        if (cashier.busy) {
            // Wait for customer to arrive at cashier
            const customer = cashier.customer;
            const atCashier = Math.abs(customer.x - customer.targetX) < 5 &&
                            Math.abs(customer.y - customer.targetY) < 5;

            if (atCashier) {
                cashier.timeRemaining -= dt;
                if (cashier.timeRemaining <= 0) {
                    customer.state = CustomerState.LEAVING;
                    customer.leaveTime = simTime;
                    customer.setTarget(950, customer.y);

                    // Update stats
                    stats.servedCustomers++;
                    stats.totalWaitTime += customer.getWaitTime();
                    stats.totalSystemTime += customer.getTotalTime();

                    cashier.busy = false;
                    cashier.customer = null;
                }
            }
        }
    });

    // Remove customers that have left the screen
    customers = customers.filter(customer => {
        if (customer.state === CustomerState.LEAVING && customer.x > 940) {
            return false;
        }
        return true;
    });

    // Update utilization stats
    const occupiedTables = tables.filter(t => t.occupied).length;
    const busyWaiters = waiters.filter(w => w.busy).length;
    const busyCooks = cooks.filter(c => c.busy).length;
    const busyCashiers = cashiers.filter(c => c.busy).length;

    stats.tableOccupiedTime += (occupiedTables / config.tables) * dt;
    stats.waiterBusyTime += (busyWaiters / config.waiters) * dt;
    stats.kitchenBusyTime += (busyCooks / config.cooks) * dt;
    stats.cashierBusyTime += (busyCashiers / config.cashiers) * dt;
}

// Rendering
function draw() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // Draw background
    ctx.fillStyle = '#f8f9fa';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Draw sections
    drawSection(50, 100, 150, 410, '待機エリア', '#ecf0f1');
    drawSection(220, 100, 530, 410, 'ダイニングエリア', '#fff');
    drawSection(770, 100, 150, 410, 'レジ', '#ecf0f1');
    drawSection(220, 520, 530, 60, 'キッチン', '#ffe5cc');

    // Draw tables
    tables.forEach((table, i) => {
        const { x, y } = tablePosition(i);
        ctx.fillStyle = table.occupied ? '#3498db' : '#bdc3c7';
        ctx.beginPath();
        ctx.arc(x, y, 25, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fff';
        ctx.font = '12px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(`T${i + 1}`, x, y + 4);
    });

    // Draw connections between waiters and customers
    waiters.forEach(waiter => {
        if (waiter.task && waiter.task.customer) {
            const customer = waiter.task.customer;
            ctx.strokeStyle = '#9b59b6';
            ctx.lineWidth = 2;
            ctx.setLineDash([5, 5]);
            ctx.beginPath();
            ctx.moveTo(waiter.x, waiter.y);
            ctx.lineTo(customer.x, customer.y);
            ctx.stroke();
            ctx.setLineDash([]);
        }
    });

    // Draw customers
    customers.forEach(customer => {
        let color = '#3498db';
        switch (customer.state) {
            case CustomerState.WAITING:
                color = '#3498db';
                break;
            case CustomerState.SEATED:
            case CustomerState.ORDERING:
                color = '#e74c3c';
                break;
            case CustomerState.WAITING_FOR_FOOD:
                color = '#f1c40f';
                break;
            case CustomerState.EATING:
                color = '#2ecc71';
                break;
            case CustomerState.WAITING_FOR_PAYMENT:
            case CustomerState.PAYING:
                color = '#f39c12';
                break;
        }

        // Check if customer is moving
        const dx = customer.targetX - customer.x;
        const dy = customer.targetY - customer.y;
        const isMoving = Math.sqrt(dx * dx + dy * dy) > 1;

        // Draw shadow if moving
        if (isMoving) {
            ctx.fillStyle = 'rgba(0, 0, 0, 0.2)';
            ctx.beginPath();
            ctx.ellipse(customer.x, customer.y + 15, 10, 4, 0, 0, Math.PI * 2);
            ctx.fill();
        }

        // Draw customer
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(customer.x, customer.y, 12, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 2;
        ctx.stroke();

        // Draw movement indicator
        if (isMoving) {
            const angle = Math.atan2(dy, dx);
            const arrowSize = 6;
            ctx.fillStyle = '#fff';
            ctx.beginPath();
            ctx.moveTo(
                customer.x + Math.cos(angle) * 5,
                customer.y + Math.sin(angle) * 5
            );
            ctx.lineTo(
                customer.x + Math.cos(angle + 2.5) * arrowSize,
                customer.y + Math.sin(angle + 2.5) * arrowSize
            );
            ctx.lineTo(
                customer.x + Math.cos(angle - 2.5) * arrowSize,
                customer.y + Math.sin(angle - 2.5) * arrowSize
            );
            ctx.closePath();
            ctx.fill();
        }
    });

    // Draw waiters
    waiters.forEach(waiter => {
        // Check if waiter is moving
        const dx = waiter.targetX - waiter.x;
        const dy = waiter.targetY - waiter.y;
        const isMoving = Math.sqrt(dx * dx + dy * dy) > 1;

        // Draw shadow if moving
        if (isMoving) {
            ctx.fillStyle = 'rgba(0, 0, 0, 0.2)';
            ctx.beginPath();
            ctx.ellipse(waiter.x, waiter.y + 15, 8, 3, 0, 0, Math.PI * 2);
            ctx.fill();
        }

        // Draw waiter
        ctx.fillStyle = waiter.busy ? '#9b59b6' : '#bdc3c7';
        ctx.fillRect(waiter.x - 10, waiter.y - 10, 20, 20);
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 2;
        ctx.strokeRect(waiter.x - 10, waiter.y - 10, 20, 20);
        ctx.fillStyle = '#fff';
        ctx.font = 'bold 10px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('W', waiter.x, waiter.y + 3);

        // Draw movement indicator
        if (isMoving) {
            const angle = Math.atan2(dy, dx);
            ctx.fillStyle = waiter.busy ? '#9b59b6' : '#95a5a6';
            ctx.beginPath();
            ctx.moveTo(
                waiter.x + Math.cos(angle) * 12,
                waiter.y + Math.sin(angle) * 12
            );
            ctx.lineTo(
                waiter.x + Math.cos(angle + 2.8) * 8,
                waiter.y + Math.sin(angle + 2.8) * 8
            );
            ctx.lineTo(
                waiter.x + Math.cos(angle - 2.8) * 8,
                waiter.y + Math.sin(angle - 2.8) * 8
            );
            ctx.closePath();
            ctx.fill();
        }
    });

    // Draw cook indicators
    cooks.forEach((cook, i) => {
        const x = 300 + i * 60;
        const y = 550;
        ctx.fillStyle = cook.busy ? '#e74c3c' : '#95a5a6';
        ctx.fillRect(x - 15, y - 15, 30, 30);
        ctx.fillStyle = '#fff';
        ctx.font = '10px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(`C${i + 1}`, x, y + 3);

        if (cook.busy) {
            const progress = 1 - (cook.timeRemaining / config.cookTime);
            ctx.fillStyle = '#2ecc71';
            ctx.fillRect(x - 15, y + 20, 30 * progress, 5);
        }
    });

    // Draw cashier indicators
    cashiers.forEach((cashier, i) => {
        const x = 895;
        const y = 250 + i * 80;
        ctx.fillStyle = cashier.busy ? '#e74c3c' : '#95a5a6';
        ctx.fillRect(x - 15, y - 15, 30, 30);
        ctx.fillStyle = '#fff';
        ctx.font = '10px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('$', x, y + 3);

        if (cashier.busy) {
            const progress = 1 - (cashier.timeRemaining / config.paymentTime);
            ctx.fillStyle = '#2ecc71';
            ctx.fillRect(x - 15, y + 20, 30 * progress, 5);
        }
    });

    // Draw queue sizes
    drawQueueInfo(125, 500, `待機: ${waitingQueue.length}`, '#3498db');
    drawQueueInfo(400, 500, `注文: ${orderQueue.length}`, '#e74c3c');
    drawQueueInfo(550, 500, `調理: ${cookingQueue.length}`, '#f1c40f');
    drawQueueInfo(895, 500, `会計: ${paymentQueue.length}`, '#f39c12');
}

function drawSection(x, y, width, height, label, color) {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, width, height);
    ctx.strokeStyle = '#bdc3c7';
    ctx.lineWidth = 2;
    ctx.strokeRect(x, y, width, height);
    ctx.fillStyle = '#7f8c8d';
    ctx.font = 'bold 14px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(label, x + width / 2, y + 20);
}

function drawQueueInfo(x, y, text, color) {
    ctx.fillStyle = color;
    ctx.font = 'bold 12px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(text, x, y);
}

// Update Stats Display
function updateStatsDisplay() {
    document.getElementById('simTime').textContent = simTime.toFixed(1);
    document.getElementById('totalCustomers').textContent = stats.totalCustomers;
    document.getElementById('servedCustomers').textContent = stats.servedCustomers;
    document.getElementById('waitingCustomers').textContent = waitingQueue.length;

    const avgWait = stats.servedCustomers > 0 ? stats.totalWaitTime / stats.servedCustomers : 0;
    document.getElementById('avgWaitTime').textContent = avgWait.toFixed(1);

    const avgTotal = stats.servedCustomers > 0 ? stats.totalSystemTime / stats.servedCustomers : 0;
    document.getElementById('avgTotalTime').textContent = avgTotal.toFixed(1);

    const throughput = simTime > 0 ? (stats.servedCustomers / simTime) * 60 : 0;
    document.getElementById('throughput').textContent = throughput.toFixed(2);

    const tableUtil = simTime > 0 ? (stats.tableOccupiedTime / simTime) * 100 : 0;
    document.getElementById('tableUtilization').textContent = tableUtil.toFixed(1);

    const waiterUtil = simTime > 0 ? (stats.waiterBusyTime / simTime) * 100 : 0;
    document.getElementById('waiterUtilization').textContent = waiterUtil.toFixed(1);

    const kitchenUtil = simTime > 0 ? (stats.kitchenBusyTime / simTime) * 100 : 0;
    document.getElementById('kitchenUtilization').textContent = kitchenUtil.toFixed(1);

    const cashierUtil = simTime > 0 ? (stats.cashierBusyTime / simTime) * 100 : 0;
    document.getElementById('cashierUtilization').textContent = cashierUtil.toFixed(1);
}

// Animation Loop
function animate(currentTime) {
    if (lastFrameTime === 0) {
        lastFrameTime = currentTime;
    }

    const deltaTime = (currentTime - lastFrameTime) / 1000;
    lastFrameTime = currentTime;

    update(deltaTime);
    draw();
    updateStatsDisplay();

    requestAnimationFrame(animate);
}

// Control Handlers
document.getElementById('startBtn').addEventListener('click', () => {
    running = true;
});

document.getElementById('pauseBtn').addEventListener('click', () => {
    running = false;
});

document.getElementById('resetBtn').addEventListener('click', () => {
    running = false;
    simTime = 0;
    customers = [];
    nextCustomerId = 1;
    nextArrivalTime = 0;
    waitingQueue = [];
    orderQueue = [];
    cookingQueue = [];
    foodReadyQueue = [];
    paymentQueue = [];
    stats.totalCustomers = 0;
    stats.servedCustomers = 0;
    stats.totalWaitTime = 0;
    stats.totalSystemTime = 0;
    stats.tableOccupiedTime = 0;
    stats.waiterBusyTime = 0;
    stats.kitchenBusyTime = 0;
    stats.cashierBusyTime = 0;
    initializeResources();
    lastFrameTime = 0;
    updateStatsDisplay();
});

// Parameter Controls
function setupControl(id, configKey, displayId) {
    const input = document.getElementById(id);
    const display = document.getElementById(displayId);

    input.addEventListener('input', () => {
        const value = parseFloat(input.value);
        config[configKey] = value;
        display.textContent = id === 'speed' ? `${value}x` : value;

        // Reinitialize resources if resource counts changed
        if (['tables', 'waiters', 'cooks', 'cashiers'].includes(configKey)) {
            initializeResources();
        }
    });
}

setupControl('tables', 'tables', 'tablesValue');
setupControl('waiters', 'waiters', 'waitersValue');
setupControl('cooks', 'cooks', 'cooksValue');
setupControl('cashiers', 'cashiers', 'cashiersValue');
setupControl('arrivalRate', 'arrivalRate', 'arrivalRateValue');
setupControl('eatingTime', 'eatingTime', 'eatingTimeValue');
setupControl('orderTime', 'orderTime', 'orderTimeValue');
setupControl('cookTime', 'cookTime', 'cookTimeValue');
setupControl('paymentTime', 'paymentTime', 'paymentTimeValue');
setupControl('speed', 'speed', 'speedValue');

// Initialize and Start
initializeResources();
requestAnimationFrame(animate);
