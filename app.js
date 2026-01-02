// ==========================================
// Streak App - Combined Logic
// ==========================================

(function() {
    'use strict';

    // ===== Constants =====
    const STORAGE_KEY = 'streakApp:v1';
    const SETTINGS_KEY = 'streakApp:settings';
    const REFLECTIONS_KEY = 'streakApp:reflections';
    const MAX_COMMITS_PER_DAY = 3;
    const FREEZES_PER_WEEK = 2;
    const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const CONFETTI_COLORS = ['#2a7de1', '#2fc1b0', '#ffb04f', '#FF3B30', '#5856D6'];
    const CATEGORY_COLORS = {
        none: '#8E8E93',
        work: '#2a7de1',
        health: '#2fc1b0',
        personal: '#ffb04f',
        learning: '#5856D6'
    };

    // ===== State & Settings =====
    let state = loadState();
    let settings = loadSettings();
    let currentView = 'today';
    let editingTaskId = null;
    let draggedTaskId = null;

    // Pomodoro State
    let pomodoroState = {
        isRunning: false,
        timeRemaining: 25 * 60,
        totalTime: 25 * 60,
        intervalId: null,
        mode: 'focus' // focus, short, long
    };

    // ===== Sound & Haptics =====
    const sounds = {
        complete: null,
        commit: null,
        celebrate: null,
        tick: null
    };

    function initSounds() {
        try {
            const AudioContext = window.AudioContext || window.webkitAudioContext;
            if (!AudioContext) return;
            
            // Simple oscillator sounds
            sounds.complete = { freq: 880, type: 'sine', duration: 0.1 };
            sounds.commit = { freq: 660, type: 'sine', duration: 0.08 };
            sounds.celebrate = { freq: 1320, type: 'triangle', duration: 0.15 };
        } catch (e) {
            console.log('Audio not supported');
        }
    }

    function playSound(type) {
        if (!settings.soundEnabled || !sounds[type]) return;
        
        try {
            const AudioContext = window.AudioContext || window.webkitAudioContext;
            const ctx = new AudioContext();
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            
            osc.type = sounds[type].type;
            osc.frequency.setValueAtTime(sounds[type].freq, ctx.currentTime);
            
            gain.gain.setValueAtTime(0.1, ctx.currentTime);
            gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + sounds[type].duration);
            
            osc.connect(gain);
            gain.connect(ctx.destination);
            
            osc.start();
            osc.stop(ctx.currentTime + sounds[type].duration);
        } catch (e) {
            // Ignore
        }
    }

    function vibrate(pattern = [10]) {
        if (settings.hapticEnabled && navigator.vibrate) {
            navigator.vibrate(pattern);
        }
    }

    // ===== Date Utilities =====
    function dateKey(date) {
        const d = date || new Date();
        const year = d.getFullYear();
        const month = String(d.getMonth() + 1).padStart(2, '0');
        const day = String(d.getDate()).padStart(2, '0');
        return `${year}-${month}-${day}`;
    }

    function updateCountdown() {
        const now = new Date();
        const tomorrow = new Date(now);
        tomorrow.setHours(24, 0, 0, 0);
        
        const diff = tomorrow - now;
        
        const hours = Math.floor(diff / (1000 * 60 * 60));
        const minutes = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
        const seconds = Math.floor((diff % (1000 * 60)) / 1000);
        
        const display = `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
        const el = document.getElementById('day-countdown');
        if (el) el.textContent = display;
    }

    function parseDate(dateKeyStr) {
        const [year, month, day] = dateKeyStr.split('-').map(Number);
        return new Date(year, month - 1, day);
    }

    function getWeekKey(date) {
        const d = new Date(date.getTime());
        d.setHours(0, 0, 0, 0);
        d.setDate(d.getDate() + 4 - (d.getDay() || 7));
        const yearStart = new Date(d.getFullYear(), 0, 1);
        const weekNum = Math.ceil(((d - yearStart) / 86400000 + 1) / 7);
        return `${d.getFullYear()}-W${String(weekNum).padStart(2, '0')}`;
    }

    function today() { return dateKey(new Date()); }
    
    function yesterday() {
        const d = new Date();
        d.setDate(d.getDate() - 1);
        return dateKey(d);
    }

    function daysAgo(n) {
        const d = new Date();
        d.setDate(d.getDate() - n);
        return dateKey(d);
    }

    // ===== Data Management =====
    function getDefaultState() {
        return {
            tasks: [],
            dayStates: {},
            streakState: {
                globalCurrent: 0,
                globalBest: 0,
                globalLastKeptDateKey: null,
                freezesRemainingThisWeek: FREEZES_PER_WEEK,
                freezeWeekKey: getWeekKey(new Date())
            },
            taskStreaks: {},
            taskOrder: []
        };
    }

    function getDefaultSettings() {
        return {
            theme: 'system',
            accentColor: '#2a7de1',
            soundEnabled: true,
            hapticEnabled: true
        };
    }

    function loadState() {
        try {
            const stored = localStorage.getItem(STORAGE_KEY);
            if (stored) {
                const parsed = JSON.parse(stored);
                return { ...getDefaultState(), ...parsed };
            }
        } catch (e) { console.error(e); }
        return getDefaultState();
    }

    function saveState(s) {
        try { localStorage.setItem(STORAGE_KEY, JSON.stringify(s)); } 
        catch (e) { console.error(e); }
    }

    function loadSettings() {
        try {
            const stored = localStorage.getItem(SETTINGS_KEY);
            if (stored) return { ...getDefaultSettings(), ...JSON.parse(stored) };
        } catch (e) { console.error(e); }
        return getDefaultSettings();
    }

    function saveSettings(s) {
        localStorage.setItem(SETTINGS_KEY, JSON.stringify(s));
        applyTheme();
    }

    // ===== Core Logic =====

    function generateId() {
        return 'task_' + Date.now().toString(36) + Math.random().toString(36).substr(2, 5);
    }

    function checkWeeklyFreezeReset() {
        const currentWeekKey = getWeekKey(new Date());
        if (state.streakState.freezeWeekKey !== currentWeekKey) {
            state.streakState.freezesRemainingThisWeek = FREEZES_PER_WEEK;
            state.streakState.freezeWeekKey = currentWeekKey;
            saveState(state);
        }
    }

    function dayCountsForStreak(dateKeyStr) {
        const dayState = state.dayStates[dateKeyStr];
        if (!dayState) return false;
        if (dayState.freezeUsed) return true;
        
        const committed = dayState.committedTaskIds || [];
        const completed = dayState.completedTaskIds || [];
        
        // Day counts if at least one committed task is completed
        return committed.some(taskId => completed.includes(taskId));
    }

    function updateGlobalStreak() {
        const todayKey = today();
        const yesterdayKey = yesterday();
        
        // Check if today counts
        const todayCounts = dayCountsForStreak(todayKey);
        
        let streak = 0;
        
        if (todayCounts) {
            streak = 1;
            state.streakState.globalLastKeptDateKey = todayKey;
            
            // Count backwards from yesterday
            let prevDate = yesterdayKey;
            while (dayCountsForStreak(prevDate)) {
                streak++;
                const d = parseDate(prevDate);
                d.setDate(d.getDate() - 1);
                prevDate = dateKey(d);
            }
        } else {
            // Today doesn't count yet - check if streak is still alive
            const lastKept = state.streakState.globalLastKeptDateKey;
            
            // If last kept was yesterday or today (already handled above but for safety), streak is alive
            if (lastKept === yesterdayKey || lastKept === todayKey) {
                streak = 0;
                let checkDate = lastKept;
                while (dayCountsForStreak(checkDate)) {
                    streak++;
                    const d = parseDate(checkDate);
                    d.setDate(d.getDate() - 1);
                    checkDate = dateKey(d);
                }
            } else {
                // Streak broken
                streak = 0;
            }
        }
        
        state.streakState.globalCurrent = streak;
        state.streakState.globalBest = Math.max(state.streakState.globalBest, streak);
        saveState(state);
    }

    function updateTaskStreak(taskId) {
        const task = state.tasks.find(t => t.id === taskId);
        if (!task || task.scheduleType === 'once') return;
        
        if (!state.taskStreaks[taskId]) {
            state.taskStreaks[taskId] = { current: 0, best: 0, lastCompletedDateKey: null };
        }
        
        const taskStreak = state.taskStreaks[taskId];
        const todayKey = today();
        
        // Check if completed today
        const dayState = state.dayStates[todayKey];
        const completedToday = dayState && dayState.completedTaskIds && dayState.completedTaskIds.includes(taskId);
        
        if (completedToday) {
            const lastCompleted = taskStreak.lastCompletedDateKey;
            
            if (!lastCompleted) {
                taskStreak.current = 1;
            } else if (lastCompleted === todayKey) {
                // Already counted
                return;
            } else {
                // Check if consecutive based on schedule
                // Simplified: just check if last completed was "recent enough" based on schedule
                // For robust logic, we'd need to check every scheduled day between lastCompleted and today
                // Here we'll assume if it's within 2x the schedule interval it's fine
                const d1 = parseDate(lastCompleted);
                const d2 = parseDate(todayKey);
                const diffDays = Math.floor((d2 - d1) / (1000 * 60 * 60 * 24));
                
                let allowedGap = 1; // Daily
                if (task.scheduleType === 'weekly') allowedGap = 7;
                
                if (diffDays <= allowedGap + 1) { // +1 for buffer
                    taskStreak.current++;
                } else {
                    taskStreak.current = 1;
                }
            }
            
            taskStreak.lastCompletedDateKey = todayKey;
            taskStreak.best = Math.max(taskStreak.best, taskStreak.current);
        }
        saveState(state);
    }

    function isTaskDueOn(task, dateKeyStr) {
        if (!task.isActive) return false;
        
        switch (task.scheduleType) {
            case 'once':
                // Only due on creation date if not done? Or always due until done?
                // Let's say always due until done or deleted
                return true; 
            case 'daily':
                return true;
            case 'weekly':
                const dayOfWeek = parseDate(dateKeyStr).getDay();
                return task.weeklyDays && task.weeklyDays.includes(dayOfWeek);
            default:
                return false;
        }
    }

    function useFreeze() {
        const yesterdayKey = yesterday();
        
        if (state.streakState.freezesRemainingThisWeek <= 0) {
            showToast('No freezes remaining this week', 'error');
            return;
        }
        
        const dayState = state.dayStates[yesterdayKey];
        if (dayState && dayState.freezeUsed) {
            showToast('Freeze already used for yesterday', 'warning');
            return;
        }
        
        if (dayCountsForStreak(yesterdayKey)) {
            showToast('Yesterday already counts for streak', 'warning');
            return;
        }
        
        // Apply freeze
        if (!state.dayStates[yesterdayKey]) {
            state.dayStates[yesterdayKey] = { committedTaskIds: [], completedTaskIds: [], freezeUsed: false };
        }
        state.dayStates[yesterdayKey].freezeUsed = true;
        state.streakState.freezesRemainingThisWeek--;
        
        saveState(state);
        updateGlobalStreak();
        render();
        showToast('Freeze used! Streak preserved.', 'success');
    }

    // ===== Task Actions =====

    function addTask(taskData) {
        const task = {
            id: generateId(),
            title: taskData.title,
            notes: taskData.notes,
            scheduleType: taskData.scheduleType,
            weeklyDays: taskData.weeklyDays || [],
            category: taskData.category || 'none',
            estimate: parseInt(taskData.estimate) || 0,
            createdAt: new Date().toISOString(),
            isActive: true
        };
        
        state.tasks.push(task);
        state.taskOrder.push(task.id);
        saveState(state);
        
        playSound('commit');
        showToast('Task added', 'success');
        render();
    }

    function updateTask(id, taskData) {
        const task = state.tasks.find(t => t.id === id);
        if (!task) return;
        
        Object.assign(task, {
            title: taskData.title,
            notes: taskData.notes,
            scheduleType: taskData.scheduleType,
            weeklyDays: taskData.weeklyDays || [],
            category: taskData.category || 'none',
            estimate: parseInt(taskData.estimate) || 0
        });
        
        saveState(state);
        showToast('Task updated', 'success');
        render();
    }

    function deleteTask(id) {
        state.tasks = state.tasks.filter(t => t.id !== id);
        state.taskOrder = state.taskOrder.filter(tid => tid !== id);
        delete state.taskStreaks[id];
        
        // Cleanup day states
        Object.values(state.dayStates).forEach(day => {
            if (day.committedTaskIds) day.committedTaskIds = day.committedTaskIds.filter(tid => tid !== id);
            if (day.completedTaskIds) day.completedTaskIds = day.completedTaskIds.filter(tid => tid !== id);
        });
        
        saveState(state);
        showToast('Task deleted', 'success');
        render();
    }

    function toggleCommit(taskId) {
        const todayKey = today();
        if (!state.dayStates[todayKey]) {
            state.dayStates[todayKey] = { committedTaskIds: [], completedTaskIds: [], freezeUsed: false };
        }
        
        const dayState = state.dayStates[todayKey];
        const index = dayState.committedTaskIds.indexOf(taskId);
        
        if (index === -1) {
            if (dayState.committedTaskIds.length >= MAX_COMMITS_PER_DAY) {
                showToast(`Max ${MAX_COMMITS_PER_DAY} commits allowed`, 'warning');
                return;
            }
            dayState.committedTaskIds.push(taskId);
            playSound('commit');
            vibrate([10]);
            showToast('Task committed', 'success');
        } else {
            dayState.committedTaskIds.splice(index, 1);
            vibrate([10]);
            showToast('Commitment removed', 'warning');
        }
        
        saveState(state);
        render();
    }

    function toggleComplete(taskId) {
        const todayKey = today();
        const task = state.tasks.find(t => t.id === taskId);
        if (!task) return;
        
        if (!state.dayStates[todayKey]) {
            state.dayStates[todayKey] = { committedTaskIds: [], completedTaskIds: [], freezeUsed: false };
        }
        
        const dayState = state.dayStates[todayKey];
        const index = dayState.completedTaskIds.indexOf(taskId);
        const wasCompleted = index !== -1;
        
        if (!wasCompleted) {
            dayState.completedTaskIds.push(taskId);
            if (task.scheduleType === 'once') task.isActive = false;
            
            playSound('complete');
            vibrate([10, 30]);
            showToast('Task completed!', 'success');
            
            // Check for celebration
            if (dayState.committedTaskIds.includes(taskId)) {
                const allCommitsDone = dayState.committedTaskIds.every(id => dayState.completedTaskIds.includes(id));
                if (allCommitsDone && dayState.committedTaskIds.length > 0) {
                    setTimeout(showConfetti, 300);
                    playSound('celebrate');
                }
            }
            
            updateTaskStreak(taskId);
        } else {
            dayState.completedTaskIds.splice(index, 1);
            if (task.scheduleType === 'once') task.isActive = true;
            vibrate([10]);
            showToast('Completion undone', 'warning');
        }
        
        saveState(state);
        updateGlobalStreak();
        render();
    }

    // ===== Rendering =====

    function render() {
        checkWeeklyFreezeReset();
        
        // Update Summary
        document.getElementById('globalStreak').textContent = state.streakState.globalCurrent;
        document.getElementById('globalBest').textContent = `Best: ${state.streakState.globalBest}`;
        
        const weekKey = getWeekKey(new Date());
        let weekCompletions = 0;
        let weekCommitDays = 0;
        
        Object.keys(state.dayStates).forEach(key => {
            if (getWeekKey(parseDate(key)) === weekKey) {
                const day = state.dayStates[key];
                if (day.completedTaskIds) weekCompletions += day.completedTaskIds.length;
                if (day.committedTaskIds && day.committedTaskIds.length > 0) weekCommitDays++;
            }
        });
        
        document.getElementById('week-completions').textContent = weekCompletions;
        document.getElementById('week-commit-days').textContent = weekCommitDays;
        document.getElementById('freeze-left').textContent = state.streakState.freezesRemainingThisWeek;
        
        // Freeze Button State
        const freezeBtn = document.getElementById('freeze-btn');
        const yesterdayKey = yesterday();
        const canFreeze = state.streakState.freezesRemainingThisWeek > 0 && 
                          !dayCountsForStreak(yesterdayKey) && 
                          state.dayStates[yesterdayKey]?.committedTaskIds?.length > 0; // Only if committed yesterday?
                          // Actually, let's allow freeze if they forgot to commit too, or just missed it.
                          // Codex logic: can freeze if yesterday missed AND day before was kept (to save streak).
                          // Let's stick to: Can freeze if yesterday missed.
        
        freezeBtn.disabled = state.streakState.freezesRemainingThisWeek <= 0 || dayCountsForStreak(yesterdayKey);

        // Render Calendar Strip
        renderCalendarStrip();
        
        // Render Views
        document.querySelectorAll('.view').forEach(el => el.classList.remove('active'));
        document.getElementById(`view-${currentView}`).classList.add('active');
        
        document.querySelectorAll('.tab').forEach(el => {
            el.classList.toggle('active', el.dataset.view === currentView);
        });
        
        if (currentView === 'today') renderTodayView();
        else if (currentView === 'all') renderAllView();
        else if (currentView === 'stats') renderStatsView();
        else if (currentView === 'history') renderHistoryView();
    }

    function renderCalendarStrip() {
        const container = document.getElementById('strip-boxes');
        container.innerHTML = '';
        
        for (let i = 6; i >= 0; i--) {
            const dKey = daysAgo(i);
            const date = parseDate(dKey);
            const dayState = state.dayStates[dKey];
            const isToday = i === 0;
            
            const kept = dayCountsForStreak(dKey);
            const frozen = dayState?.freezeUsed;
            const committed = dayState?.committedTaskIds?.length > 0;
            
            const el = document.createElement('div');
            el.className = `strip-box ${isToday ? 'today' : ''} ${frozen ? 'freeze' : (kept ? 'kept' : (committed ? 'committed' : ''))}`;
            el.innerHTML = `
                <span class="day-name">${DAY_NAMES[date.getDay()]}</span>
                <span class="day-num">${date.getDate()}</span>
            `;
            container.appendChild(el);
        }
    }

    function createTaskElement(task, options = {}) {
        const todayKey = today();
        const dayState = state.dayStates[todayKey] || {};
        const isCommitted = dayState.committedTaskIds?.includes(task.id);
        const isCompleted = dayState.completedTaskIds?.includes(task.id);
        const streak = state.taskStreaks[task.id]?.current || 0;
        
        const el = document.createElement('div');
        el.className = `task-item ${isCompleted ? 'completed' : ''}`;
        el.draggable = true;
        el.dataset.id = task.id;
        
        // Drag events
        el.addEventListener('dragstart', e => {
            draggedTaskId = task.id;
            e.target.style.opacity = '0.5';
        });
        el.addEventListener('dragend', e => {
            draggedTaskId = null;
            e.target.style.opacity = '1';
        });
        el.addEventListener('dragover', e => e.preventDefault());
        el.addEventListener('drop', e => {
            e.preventDefault();
            if (draggedTaskId && draggedTaskId !== task.id) {
                const fromIdx = state.taskOrder.indexOf(draggedTaskId);
                const toIdx = state.taskOrder.indexOf(task.id);
                state.taskOrder.splice(fromIdx, 1);
                state.taskOrder.splice(toIdx, 0, draggedTaskId);
                saveState(state);
                render();
            }
        });

        let badges = [];
        if (task.scheduleType !== 'once') badges.push(task.scheduleType === 'daily' ? 'Daily' : 'Weekly');
        if (streak > 0) badges.push(`🔥 ${streak}`);
        if (task.estimate > 0) badges.push(`⏱ ${task.estimate}m`);
        if (task.category !== 'none') badges.push(task.category);

        el.innerHTML = `
            <div class="task-checkbox ${isCompleted ? 'checked' : ''}" role="button">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><polyline points="20 6 9 17 4 12"></polyline></svg>
            </div>
            <div class="task-content">
                <div class="task-title">${task.title}</div>
                ${task.notes ? `<div class="task-notes">${task.notes}</div>` : ''}
                <div class="task-meta">
                    ${badges.map(b => `<span class="badge ${b.includes('🔥') ? 'streak' : ''}">${b}</span>`).join('')}
                </div>
            </div>
            <div class="task-actions">
                <button class="action-btn edit-btn" title="Edit">✎</button>
                ${!isCompleted ? `<button class="action-btn commit-btn ${isCommitted ? 'active' : ''}" title="Commit">★</button>` : ''}
                <button class="action-btn delete-btn" title="Delete">🗑</button>
            </div>
        `;

        // Event Listeners
        el.querySelector('.task-checkbox').addEventListener('click', () => toggleComplete(task.id));
        el.querySelector('.edit-btn').addEventListener('click', () => openTaskModal(task));
        el.querySelector('.delete-btn').addEventListener('click', () => {
            if(confirm('Delete this task?')) deleteTask(task.id);
        });
        
        const commitBtn = el.querySelector('.commit-btn');
        if (commitBtn) commitBtn.addEventListener('click', () => toggleCommit(task.id));

        return el;
    }

    function renderTodayView() {
        const todayKey = today();
        const dayState = state.dayStates[todayKey] || {};
        const committedIds = dayState.committedTaskIds || [];
        
        document.getElementById('today-label').textContent = new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
        document.getElementById('commit-count').textContent = `(${committedIds.length}/${MAX_COMMITS_PER_DAY})`;
        
        const committedList = document.getElementById('today-committed-list');
        const dueList = document.getElementById('today-due-list');
        
        committedList.innerHTML = '';
        dueList.innerHTML = '';
        
        const tasksDue = state.tasks.filter(t => t.isActive && isTaskDueOn(t, todayKey));
        
        // Sort by order
        tasksDue.sort((a, b) => state.taskOrder.indexOf(a.id) - state.taskOrder.indexOf(b.id));
        
        let hasCommitted = false;
        let hasDue = false;
        
        tasksDue.forEach(task => {
            if (committedIds.includes(task.id)) {
                committedList.appendChild(createTaskElement(task));
                hasCommitted = true;
            } else {
                dueList.appendChild(createTaskElement(task));
                hasDue = true;
            }
        });
        
        document.getElementById('today-committed-empty').style.display = hasCommitted ? 'none' : 'block';
        document.getElementById('today-due-empty').style.display = hasDue ? 'none' : 'block';
    }

    function renderAllView() {
        const list = document.getElementById('all-list');
        list.innerHTML = '';
        
        const activeTasks = state.tasks.filter(t => t.isActive);
        activeTasks.sort((a, b) => state.taskOrder.indexOf(a.id) - state.taskOrder.indexOf(b.id));
        
        if (activeTasks.length === 0) {
            document.getElementById('all-empty').style.display = 'block';
        } else {
            document.getElementById('all-empty').style.display = 'none';
            activeTasks.forEach(task => list.appendChild(createTaskElement(task)));
        }
    }

    function renderHistoryView() {
        const list = document.getElementById('history-list');
        list.innerHTML = '';
        
        let hasHistory = false;
        for (let i = 1; i <= 14; i++) {
            const dKey = daysAgo(i);
            const dayState = state.dayStates[dKey];
            if (!dayState) continue;
            
            hasHistory = true;
            const date = parseDate(dKey);
            const kept = dayCountsForStreak(dKey);
            const frozen = dayState.freezeUsed;
            
            const el = document.createElement('div');
            el.className = 'history-day';
            el.innerHTML = `
                <div class="history-header">
                    <span class="history-date">${date.toLocaleDateString()}</span>
                    <span class="history-status ${frozen ? 'frozen' : (kept ? 'completed' : 'missed')}">
                        ${frozen ? 'Frozen' : (kept ? 'Kept' : 'Missed')}
                    </span>
                </div>
                <div class="history-tasks">
                    ${(dayState.completedTaskIds || []).map(tid => {
                        const t = state.tasks.find(x => x.id === tid);
                        return t ? `<span class="history-task-dot">${t.title}</span>` : '';
                    }).join('')}
                </div>
            `;
            list.appendChild(el);
        }
        
        document.getElementById('history-empty').style.display = hasHistory ? 'none' : 'block';
    }

    function renderStatsView() {
        // Weekly Chart
        const chart = document.getElementById('weekly-chart');
        chart.innerHTML = '';
        const weekData = [];
        let max = 0;
        for(let i=6; i>=0; i--) {
            const dKey = daysAgo(i);
            const count = state.dayStates[dKey]?.completedTaskIds?.length || 0;
            if(count > max) max = count;
            weekData.push({ day: DAY_NAMES[parseDate(dKey).getDay()], count });
        }
        weekData.forEach(d => {
            const el = document.createElement('div');
            el.className = 'bar-day';
            el.innerHTML = `
                <div class="bar ${d.count > 0 ? 'filled' : ''}" style="height: ${max ? (d.count/max)*100 : 0}%"></div>
                <span class="bar-label">${d.day}</span>
            `;
            chart.appendChild(el);
        });

        // Heatmap
        const heatmap = document.getElementById('monthly-heatmap');
        heatmap.innerHTML = '';
        for(let i=29; i>=0; i--) {
            const dKey = daysAgo(i);
            const count = state.dayStates[dKey]?.completedTaskIds?.length || 0;
            const el = document.createElement('div');
            el.className = `heatmap-day level-${Math.min(count, 4)}`;
            el.title = `${dKey}: ${count} tasks`;
            heatmap.appendChild(el);
        }

        // Category Stats
        const catStats = document.getElementById('category-stats');
        catStats.innerHTML = '';
        const counts = {};
        let total = 0;
        Object.values(state.dayStates).forEach(day => {
            (day.completedTaskIds || []).forEach(tid => {
                const t = state.tasks.find(x => x.id === tid);
                if(t && t.category) {
                    counts[t.category] = (counts[t.category] || 0) + 1;
                    total++;
                }
            });
        });
        Object.entries(counts).forEach(([cat, count]) => {
            if(cat === 'none') return;
            const pct = (count/total)*100;
            const el = document.createElement('div');
            el.className = 'category-stat';
            el.innerHTML = `
                <div class="category-color" style="background: ${CATEGORY_COLORS[cat]}"></div>
                <span class="category-name">${cat}</span>
                <div class="category-bar-container">
                    <div class="category-bar" style="width: ${pct}%; background: ${CATEGORY_COLORS[cat]}"></div>
                </div>
                <span class="category-count">${count}</span>
            `;
            catStats.appendChild(el);
        });
        
        // Streak Stats
        const streakStats = document.getElementById('streak-stats');
        streakStats.innerHTML = `
            <div class="streak-stat">
                <div class="streak-stat-value">${state.streakState.globalCurrent}</div>
                <div class="streak-stat-label">Current</div>
            </div>
            <div class="streak-stat">
                <div class="streak-stat-value">${state.streakState.globalBest}</div>
                <div class="streak-stat-label">Best</div>
            </div>
        `;
    }

    // ===== UI Helpers =====

    function showToast(msg, type='success') {
        const container = document.getElementById('toast-container');
        const el = document.createElement('div');
        el.className = 'toast';
        el.textContent = msg;
        container.appendChild(el);
        setTimeout(() => {
            el.style.opacity = '0';
            setTimeout(() => el.remove(), 300);
        }, 2500);
    }

    function showConfetti() {
        const container = document.getElementById('confettiContainer');
        for(let i=0; i<50; i++) {
            const el = document.createElement('div');
            el.className = 'confetti';
            el.style.left = Math.random() * 100 + '%';
            el.style.backgroundColor = CONFETTI_COLORS[Math.floor(Math.random() * CONFETTI_COLORS.length)];
            el.style.animationDelay = Math.random() * 0.5 + 's';
            container.appendChild(el);
            setTimeout(() => el.remove(), 3000);
        }
    }

    // ===== Modals =====
    
    function openTaskModal(task = null) {
        const modal = document.getElementById('task-modal');
        const form = document.getElementById('task-form');
        
        if (task) {
            document.getElementById('modal-title').textContent = 'Edit Task';
            document.getElementById('edit-task-id').value = task.id;
            document.getElementById('task-title').value = task.title;
            document.getElementById('task-notes').value = task.notes || '';
            document.getElementById('task-schedule').value = task.scheduleType;
            document.getElementById('task-estimate').value = task.estimate;
            
            // Set category
            document.querySelectorAll('.category-btn').forEach(b => {
                b.classList.toggle('active', b.dataset.category === task.category);
            });
            
            // Set estimate
            document.querySelectorAll('.estimate-btn').forEach(b => {
                b.classList.toggle('active', parseInt(b.dataset.minutes) === task.estimate);
            });
            
            // Set days
            if (task.scheduleType === 'weekly') {
                document.getElementById('weekly-days').classList.remove('hidden');
                document.querySelectorAll('#weekly-days input').forEach(inp => {
                    inp.checked = task.weeklyDays.includes(parseInt(inp.value));
                });
            } else {
                document.getElementById('weekly-days').classList.add('hidden');
            }
        } else {
            document.getElementById('modal-title').textContent = 'New Task';
            form.reset();
            document.getElementById('edit-task-id').value = '';
            document.getElementById('weekly-days').classList.add('hidden');
            // Reset buttons
            document.querySelectorAll('.category-btn').forEach(b => b.classList.remove('active'));
            document.querySelector('.category-btn[data-category="none"]').classList.add('active');
            document.querySelectorAll('.estimate-btn').forEach(b => b.classList.remove('active'));
            document.querySelector('.estimate-btn[data-minutes="0"]').classList.add('active');
        }
        
        modal.classList.remove('hidden');
        modal.setAttribute('aria-hidden', 'false');
    }

    function closeModals() {
        document.querySelectorAll('.modal-overlay').forEach(el => {
            el.classList.add('hidden');
            el.setAttribute('aria-hidden', 'true');
        });
    }

    // ===== Pomodoro =====
    
    function updatePomodoroDisplay() {
        const mins = Math.floor(pomodoroState.timeRemaining / 60);
        const secs = pomodoroState.timeRemaining % 60;
        document.getElementById('pomodoro-time').textContent = `${mins}:${secs.toString().padStart(2, '0')}`;
        
        const total = pomodoroState.totalTime;
        const progress = (total - pomodoroState.timeRemaining) / total;
        const offset = 339.292 * (1 - progress); // 2 * PI * 54
        document.getElementById('pomodoro-ring').style.strokeDashoffset = offset;
    }

    function togglePomodoro() {
        if (pomodoroState.isRunning) {
            clearInterval(pomodoroState.intervalId);
            pomodoroState.isRunning = false;
            document.getElementById('pomodoro-start').textContent = '▶';
        } else {
            pomodoroState.isRunning = true;
            document.getElementById('pomodoro-start').textContent = '⏸';
            pomodoroState.intervalId = setInterval(() => {
                if (pomodoroState.timeRemaining > 0) {
                    pomodoroState.timeRemaining--;
                    updatePomodoroDisplay();
                } else {
                    togglePomodoro();
                    playSound('celebrate');
                    showToast('Timer finished!', 'success');
                    vibrate([200, 100, 200]);
                }
            }, 1000);
        }
    }

    // ===== Initialization =====

    function init() {
        initSounds();
        applyTheme();
        updateCountdown();
        setInterval(updateCountdown, 1000);
        
        // Register Service Worker
        if ('serviceWorker' in navigator) {
            navigator.serviceWorker.register('sw.js')
                .then(() => console.log('Service Worker Registered'))
                .catch(e => console.log('Service Worker Failed', e));
        }
        
        // Event Listeners
        document.getElementById('add-task-btn').addEventListener('click', () => openTaskModal());
        document.getElementById('close-modal-btn').addEventListener('click', closeModals);
        document.getElementById('cancel-modal-btn').addEventListener('click', closeModals);
        
        document.getElementById('task-form').addEventListener('submit', e => {
            e.preventDefault();
            const id = document.getElementById('edit-task-id').value;
            const data = {
                title: document.getElementById('task-title').value,
                notes: document.getElementById('task-notes').value,
                scheduleType: document.getElementById('task-schedule').value,
                category: document.querySelector('.category-btn.active')?.dataset.category || 'none',
                estimate: document.querySelector('.estimate-btn.active')?.dataset.minutes || 0,
                weeklyDays: Array.from(document.querySelectorAll('#weekly-days input:checked')).map(i => parseInt(i.value))
            };
            
            if (id) updateTask(id, data);
            else addTask(data);
            closeModals();
        });

        // Category & Estimate Selection
        document.querySelectorAll('.category-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                document.querySelectorAll('.category-btn').forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
            });
        });
        document.querySelectorAll('.estimate-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                document.querySelectorAll('.estimate-btn').forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
            });
        });

        // Schedule Change
        document.getElementById('task-schedule').addEventListener('change', e => {
            const weekly = document.getElementById('weekly-days');
            if (e.target.value === 'weekly') weekly.classList.remove('hidden');
            else weekly.classList.add('hidden');
        });

        // View Tabs
        document.querySelectorAll('.tab').forEach(tab => {
            tab.addEventListener('click', () => {
                currentView = tab.dataset.view;
                render();
            });
        });

        // Freeze
        document.getElementById('freeze-btn').addEventListener('click', useFreeze);

        // Settings
        document.getElementById('settings-btn').addEventListener('click', () => {
            document.getElementById('settings-modal').classList.remove('hidden');
        });
        document.getElementById('close-settings-btn').addEventListener('click', closeModals);
        
        document.getElementById('theme-toggle').addEventListener('click', () => {
            settings.theme = settings.theme === 'dark' ? 'light' : 'dark';
            saveSettings(settings);
        });
        
        document.getElementById('theme-select').addEventListener('change', e => {
            settings.theme = e.target.value;
            saveSettings(settings);
        });

        // Pomodoro
        document.getElementById('pomodoro-toggle').addEventListener('click', () => {
            document.getElementById('pomodoro-widget').classList.toggle('active');
        });
        document.getElementById('pomodoro-close').addEventListener('click', () => {
            document.getElementById('pomodoro-widget').classList.remove('active');
        });
        document.getElementById('pomodoro-start').addEventListener('click', togglePomodoro);
        document.getElementById('pomodoro-reset').addEventListener('click', () => {
            if(pomodoroState.isRunning) togglePomodoro();
            pomodoroState.timeRemaining = pomodoroState.totalTime;
            updatePomodoroDisplay();
        });
        
        document.querySelectorAll('.pomodoro-mode').forEach(btn => {
            btn.addEventListener('click', () => {
                document.querySelectorAll('.pomodoro-mode').forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
                const mins = parseInt(btn.dataset.minutes);
                pomodoroState.totalTime = mins * 60;
                pomodoroState.timeRemaining = mins * 60;
                if(pomodoroState.isRunning) togglePomodoro();
                updatePomodoroDisplay();
            });
        });

        // Keyboard Shortcuts
        document.addEventListener('keydown', e => {
            if (e.key === 'Escape') closeModals();
            if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
            if (e.key.toLowerCase() === 'n') openTaskModal();
            if (e.key.toLowerCase() === 't') document.getElementById('pomodoro-widget').classList.toggle('active');
        });

        render();
    }

    function applyTheme() {
        const theme = settings.theme === 'system' 
            ? (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
            : settings.theme;
        document.body.dataset.theme = theme;
        document.getElementById('theme-select').value = settings.theme;
        document.getElementById('theme-toggle').innerHTML = theme === 'dark' ? '<span class="theme-icon">☀️</span>' : '<span class="theme-icon">🌙</span>';
    }

    // Start
    init();

})();
