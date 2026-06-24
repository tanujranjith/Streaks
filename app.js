// ==========================================
// To-Do + Streak App - Main Application Logic
// ==========================================

(function() {
    'use strict';

    // ===== Constants =====
    const STORAGE_KEY = 'todoStreakApp:v1';
    const SETTINGS_KEY = 'todoStreakApp:settings';
    const REFLECTIONS_KEY = 'todoStreakApp:reflections';
    const MAX_COMMITS_PER_DAY = 3;
    const FREEZES_PER_WEEK = 2;
    const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const CONFETTI_COLORS = ['#FF9500', '#007AFF', '#34C759', '#FF3B30', '#5856D6', '#FF2D55'];
    const CATEGORY_COLORS = {
        none: '#82775F',
        work: '#5B8AA6',
        health: '#5E8C5A',
        personal: '#C9962B',
        learning: '#8E6FA8'
    };
    const MILESTONES = [7, 14, 21, 30, 50, 100, 150, 200, 365];

    // ===== Achievements =====
    // Each achievement is unlocked once its `check(stats)` returns true; it then
    // stays unlocked permanently (tracked in state.achievements).
    const ACHIEVEMENTS = [
        { id: 'first-task',    icon: '🌱', title: 'Seedling',      desc: 'Create your first task',        check: s => s.taskCount >= 1 },
        { id: 'first-commit',  icon: '☀️', title: 'Day One',        desc: 'Commit to your first task',     check: s => s.everCommitted },
        { id: 'first-bloom',   icon: '🌸', title: 'First Bloom',    desc: 'Complete your first task',      check: s => s.totalCompleted >= 1 },
        { id: 'perfect-day',   icon: '🎯', title: 'Full Focus',     desc: 'Finish every committed task in a day', check: s => s.perfectDayEver },
        { id: 'cold-save',     icon: '❄️', title: 'Cold Save',      desc: 'Use a streak freeze',           check: s => s.freezeUsedEver },
        { id: 'mindful',       icon: '📝', title: 'Mindful',        desc: 'Save your first reflection',    check: s => s.reflectionCount >= 1 },
        { id: 'complete-10',   icon: '🍃', title: 'Getting Going',  desc: 'Complete 10 tasks',             check: s => s.totalCompleted >= 10 },
        { id: 'complete-50',   icon: '🌾', title: 'Cultivator',     desc: 'Complete 50 tasks',             check: s => s.totalCompleted >= 50 },
        { id: 'complete-100',  icon: '🏆', title: 'Harvest',        desc: 'Complete 100 tasks',            check: s => s.totalCompleted >= 100 },
        { id: 'streak-7',      icon: '⭐', title: 'Week Warrior',   desc: 'Reach a 7-day streak',          check: s => s.bestStreak >= 7 },
        { id: 'streak-30',     icon: '🌳', title: 'Deep Roots',     desc: 'Reach a 30-day streak',         check: s => s.bestStreak >= 30 },
        { id: 'streak-100',    icon: '💎', title: 'Centurion',      desc: 'Reach a 100-day streak',        check: s => s.bestStreak >= 100 }
    ];

    // ===== Sound Effects =====
    const sounds = {
        complete: null,
        commit: null,
        celebrate: null,
        tick: null
    };

    function initSounds() {
        // Create audio context on user interaction
        try {
            sounds.complete = createTone(880, 0.1);
            sounds.commit = createTone(660, 0.08);
            sounds.celebrate = createTone(1320, 0.15);
            sounds.tick = createTone(440, 0.05);
        } catch (e) {
            console.log('Web Audio not supported');
        }
    }

    function createTone(frequency, duration) {
        return { frequency, duration };
    }

    function playSound(soundName) {
        const settings = loadSettings();
        if (!settings.soundEnabled) return;
        
        const sound = sounds[soundName];
        if (!sound) return;
        
        try {
            const audioContext = new (window.AudioContext || window.webkitAudioContext)();
            const oscillator = audioContext.createOscillator();
            const gainNode = audioContext.createGain();
            
            oscillator.connect(gainNode);
            gainNode.connect(audioContext.destination);
            
            oscillator.frequency.value = sound.frequency;
            oscillator.type = 'sine';
            
            gainNode.gain.setValueAtTime(0.3, audioContext.currentTime);
            gainNode.gain.exponentialRampToValueAtTime(0.01, audioContext.currentTime + sound.duration);
            
            oscillator.start(audioContext.currentTime);
            oscillator.stop(audioContext.currentTime + sound.duration);
        } catch (e) {
            // Ignore audio errors
        }
    }

    // ===== Haptic Feedback =====
    function vibrate(pattern = [10]) {
        const settings = loadSettings();
        if (!settings.hapticEnabled) return;
        
        if (navigator.vibrate) {
            navigator.vibrate(pattern);
        }
    }

    // ===== Date Utilities =====
    
    /**
     * Convert Date to "YYYY-MM-DD" string in local timezone
     */
    function dateKey(date) {
        const d = date || new Date();
        const year = d.getFullYear();
        const month = String(d.getMonth() + 1).padStart(2, '0');
        const day = String(d.getDate()).padStart(2, '0');
        return `${year}-${month}-${day}`;
    }

    /**
     * Parse "YYYY-MM-DD" string to Date at midnight local time
     */
    function parseDate(dateKeyStr) {
        const [year, month, day] = dateKeyStr.split('-').map(Number);
        return new Date(year, month - 1, day);
    }

    /**
     * Get ISO week number for a date (local timezone)
     */
    function getWeekKey(date) {
        const d = new Date(date.getTime());
        d.setHours(0, 0, 0, 0);
        d.setDate(d.getDate() + 4 - (d.getDay() || 7));
        const yearStart = new Date(d.getFullYear(), 0, 1);
        const weekNum = Math.ceil(((d - yearStart) / 86400000 + 1) / 7);
        return `${d.getFullYear()}-W${String(weekNum).padStart(2, '0')}`;
    }

    /**
     * Get today's date key
     */
    function today() {
        return dateKey(new Date());
    }

    /**
     * Get yesterday's date key
     */
    function yesterday() {
        const d = new Date();
        d.setDate(d.getDate() - 1);
        return dateKey(d);
    }

    /**
     * Get date key for N days ago
     */
    function daysAgo(n) {
        const d = new Date();
        d.setDate(d.getDate() - n);
        return dateKey(d);
    }

    /**
     * Check if two date keys are consecutive days
     */
    function areConsecutiveDays(dateKey1, dateKey2) {
        const d1 = parseDate(dateKey1);
        const d2 = parseDate(dateKey2);
        const diff = Math.abs(d2 - d1) / (1000 * 60 * 60 * 24);
        return diff === 1;
    }

    /**
     * Get day of week (0-6) from date key
     */
    function getDayOfWeek(dateKeyStr) {
        return parseDate(dateKeyStr).getDay();
    }

    // ===== UUID Generator =====
    function generateId() {
        return 'id_' + Date.now().toString(36) + '_' + Math.random().toString(36).substr(2, 9);
    }

    // ===== Data Model =====
    
    /**
     * Default/empty state
     */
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
            taskOrder: [], // For drag-and-drop ordering
            achievements: [] // Unlocked achievement ids
        };
    }

    /**
     * Default settings
     */
    function getDefaultSettings() {
        return {
            theme: 'system',
            accentColor: '#B8860B',
            soundEnabled: true,
            hapticEnabled: true
        };
    }

    /**
     * Load settings from localStorage
     */
    function loadSettings() {
        try {
            const stored = localStorage.getItem(SETTINGS_KEY);
            if (stored) {
                return { ...getDefaultSettings(), ...JSON.parse(stored) };
            }
        } catch (e) {
            console.error('Failed to load settings:', e);
        }
        return getDefaultSettings();
    }

    /**
     * Save settings to localStorage
     */
    function saveSettings(settings) {
        try {
            localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
        } catch (e) {
            console.error('Failed to save settings:', e);
        }
    }

    /**
     * Load reflections from localStorage
     */
    function loadReflections() {
        try {
            const stored = localStorage.getItem(REFLECTIONS_KEY);
            if (stored) return JSON.parse(stored);
        } catch (e) {
            console.error('Failed to load reflections:', e);
        }
        return {};
    }

    /**
     * Save reflections to localStorage
     */
    function saveReflections(reflections) {
        try {
            localStorage.setItem(REFLECTIONS_KEY, JSON.stringify(reflections));
        } catch (e) {
            console.error('Failed to save reflections:', e);
        }
    }

    /**
     * Load state from localStorage
     */
    function loadState() {
        try {
            const stored = localStorage.getItem(STORAGE_KEY);
            if (stored) {
                const state = JSON.parse(stored);
                // Ensure all properties exist (migration)
                return {
                    ...getDefaultState(),
                    ...state,
                    streakState: {
                        ...getDefaultState().streakState,
                        ...(state.streakState || {})
                    }
                };
            }
        } catch (e) {
            console.error('Failed to load state:', e);
        }
        return getDefaultState();
    }

    /**
     * Save state to localStorage
     */
    function saveState(state) {
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
        } catch (e) {
            console.error('Failed to save state:', e);
        }
    }

    // ===== Application State =====
    let state = loadState();
    let settings = loadSettings();
    let reflections = loadReflections();
    let currentView = 'today';
    let editingTaskId = null;
    let draggedTaskId = null;

    // ===== Pomodoro State =====
    let pomodoroState = {
        isRunning: false,
        timeRemaining: 25 * 60,
        totalTime: 25 * 60,
        intervalId: null
    };

    // ===== Streak Logic =====

    /**
     * Reset weekly freezes if we're in a new week
     */
    function checkWeeklyFreezeReset() {
        const currentWeekKey = getWeekKey(new Date());
        if (state.streakState.freezeWeekKey !== currentWeekKey) {
            state.streakState.freezesRemainingThisWeek = FREEZES_PER_WEEK;
            state.streakState.freezeWeekKey = currentWeekKey;
            saveState(state);
        }
    }

    /**
     * Check if a day counts for the global streak
     * A day counts if user completed at least 1 committed task
     */
    function dayCountsForStreak(dateKeyStr) {
        const dayState = state.dayStates[dateKeyStr];
        if (!dayState) return false;
        if (dayState.freezeUsed) return true;
        
        const committed = dayState.committedTaskIds || [];
        const completed = dayState.completedTaskIds || [];
        
        // Check if at least one committed task was completed
        return committed.some(taskId => completed.includes(taskId));
    }

    /**
     * Calculate and update global streak
     */
    function updateGlobalStreak() {
        const todayKey = today();
        const yesterdayKey = yesterday();
        
        // Check if today counts
        const todayCounts = dayCountsForStreak(todayKey);
        
        // Determine current streak
        let streak = 0;
        let checkDate = todayKey;
        
        // If today counts, start counting from today
        // Otherwise, check if yesterday was the last kept day
        if (todayCounts) {
            streak = 1;
            state.streakState.globalLastKeptDateKey = todayKey;
            
            // Count backwards
            let prevDate = yesterday();
            while (dayCountsForStreak(prevDate)) {
                streak++;
                const d = parseDate(prevDate);
                d.setDate(d.getDate() - 1);
                prevDate = dateKey(d);
            }
        } else {
            // Today doesn't count yet - check if streak is still alive
            const lastKept = state.streakState.globalLastKeptDateKey;
            if (lastKept === todayKey || lastKept === yesterdayKey) {
                // Streak is still alive (either today or yesterday was kept)
                streak = 0;
                let checkDate = lastKept;
                while (dayCountsForStreak(checkDate)) {
                    streak++;
                    const d = parseDate(checkDate);
                    d.setDate(d.getDate() - 1);
                    checkDate = dateKey(d);
                }
            }
        }
        
        state.streakState.globalCurrent = streak;
        state.streakState.globalBest = Math.max(state.streakState.globalBest, streak);
        saveState(state);
    }

    /**
     * Update per-task streak for a repeating task
     */
    function updateTaskStreak(taskId) {
        const task = state.tasks.find(t => t.id === taskId);
        if (!task || task.scheduleType === 'once') return;
        
        if (!state.taskStreaks[taskId]) {
            state.taskStreaks[taskId] = { current: 0, best: 0, lastCompletedDateKey: null };
        }
        
        const taskStreak = state.taskStreaks[taskId];
        const todayKey = today();
        
        // Check if task was completed today
        const todayState = state.dayStates[todayKey];
        const completedToday = todayState && todayState.completedTaskIds && 
                               todayState.completedTaskIds.includes(taskId);
        
        if (completedToday) {
            const lastCompleted = taskStreak.lastCompletedDateKey;
            
            if (!lastCompleted) {
                // First completion ever
                taskStreak.current = 1;
            } else if (lastCompleted === todayKey) {
                // Already counted today
                return;
            } else {
                // Check if this is a consecutive scheduled day
                const prevScheduledDay = findPreviousScheduledDay(task, todayKey);
                if (prevScheduledDay === lastCompleted) {
                    taskStreak.current++;
                } else {
                    // Streak broken, start fresh
                    taskStreak.current = 1;
                }
            }
            
            taskStreak.lastCompletedDateKey = todayKey;
            taskStreak.best = Math.max(taskStreak.best, taskStreak.current);
        }
        
        saveState(state);
    }

    /**
     * Find the previous scheduled day for a task before a given date
     */
    function findPreviousScheduledDay(task, fromDateKey) {
        const fromDate = parseDate(fromDateKey);
        
        for (let i = 1; i <= 14; i++) {
            const checkDate = new Date(fromDate);
            checkDate.setDate(checkDate.getDate() - i);
            const checkKey = dateKey(checkDate);
            
            if (isTaskDueOn(task, checkKey)) {
                return checkKey;
            }
        }
        return null;
    }

    /**
     * Check if a task is due on a specific date
     */
    function isTaskDueOn(task, dateKeyStr) {
        if (!task.isActive) return false;
        
        switch (task.scheduleType) {
            case 'once':
                // One-time tasks are only due on their creation date if not completed
                return dateKey(new Date(task.createdAt)) === dateKeyStr;
            case 'daily':
                return true;
            case 'weekly':
                const dayOfWeek = getDayOfWeek(dateKeyStr);
                return task.weeklyDays && task.weeklyDays.includes(dayOfWeek);
            default:
                return false;
        }
    }

    /**
     * Use a freeze for yesterday
     */
    function useFreeze() {
        const yesterdayKey = yesterday();
        
        // Check if eligible
        if (state.streakState.freezesRemainingThisWeek <= 0) {
            showToast('No freezes remaining this week', 'error');
            return false;
        }
        
        // Check if yesterday would break the streak
        const yesterdayState = state.dayStates[yesterdayKey];
        if (yesterdayState && yesterdayState.freezeUsed) {
            showToast('Freeze already used for yesterday', 'warning');
            return false;
        }
        
        // Check if yesterday had commits that weren't completed
        const hadCommits = yesterdayState && 
                          yesterdayState.committedTaskIds && 
                          yesterdayState.committedTaskIds.length > 0;
        const completedCommit = dayCountsForStreak(yesterdayKey);
        
        if (!hadCommits) {
            showToast('No tasks were committed yesterday', 'warning');
            return false;
        }
        
        if (completedCommit) {
            showToast('Yesterday already counts for your streak', 'warning');
            return false;
        }
        
        // Apply freeze
        if (!state.dayStates[yesterdayKey]) {
            state.dayStates[yesterdayKey] = { committedTaskIds: [], completedTaskIds: [], freezeUsed: false };
        }
        state.dayStates[yesterdayKey].freezeUsed = true;
        state.streakState.freezesRemainingThisWeek--;
        
        saveState(state);
        updateGlobalStreak();
        showToast('Freeze used! Streak preserved.', 'success');
        return true;
    }

    // ===== Task Management =====

    /**
     * Add a new task
     */
    function addTask(title, notes, scheduleType, weeklyDays, category = 'none', estimate = 0) {
        const task = {
            id: generateId(),
            title: title.trim(),
            notes: notes.trim(),
            scheduleType,
            weeklyDays: scheduleType === 'weekly' ? weeklyDays : [],
            category,
            estimate,
            createdAt: new Date().toISOString(),
            isActive: true
        };
        
        state.tasks.push(task);
        state.taskOrder.push(task.id);
        saveState(state);
        playSound('commit');
        vibrate([10]);
        showToast('Task added', 'success');
        return task;
    }

    /**
     * Update an existing task
     */
    function updateTask(taskId, title, notes, scheduleType, weeklyDays, category = 'none', estimate = 0) {
        const task = state.tasks.find(t => t.id === taskId);
        if (!task) return null;
        
        task.title = title.trim();
        task.notes = notes.trim();
        task.scheduleType = scheduleType;
        task.weeklyDays = scheduleType === 'weekly' ? weeklyDays : [];
        task.category = category;
        task.estimate = estimate;
        
        saveState(state);
        showToast('Task updated', 'success');
        return task;
    }

    /**
     * Delete a task
     */
    function deleteTask(taskId) {
        const index = state.tasks.findIndex(t => t.id === taskId);
        if (index !== -1) {
            state.tasks.splice(index, 1);
            delete state.taskStreaks[taskId];
            
            // Remove from task order
            const orderIndex = state.taskOrder.indexOf(taskId);
            if (orderIndex !== -1) {
                state.taskOrder.splice(orderIndex, 1);
            }
            
            // Remove from all day states
            for (const dateKeyStr in state.dayStates) {
                const dayState = state.dayStates[dateKeyStr];
                dayState.committedTaskIds = dayState.committedTaskIds.filter(id => id !== taskId);
                dayState.completedTaskIds = dayState.completedTaskIds.filter(id => id !== taskId);
            }
            
            saveState(state);
            vibrate([10, 30, 10]);
            showToast('Task deleted', 'success');
        }
    }

    /**
     * Reorder tasks (for drag and drop)
     */
    function reorderTasks(fromId, toId) {
        const fromIndex = state.taskOrder.indexOf(fromId);
        const toIndex = state.taskOrder.indexOf(toId);
        
        if (fromIndex === -1 || toIndex === -1) return;
        
        state.taskOrder.splice(fromIndex, 1);
        state.taskOrder.splice(toIndex, 0, fromId);
        
        saveState(state);
    }

    /**
     * Get tasks due today
     */
    function getTasksDueToday() {
        const todayKey = today();
        return state.tasks.filter(task => task.isActive && isTaskDueOn(task, todayKey));
    }

    /**
     * Get all active tasks
     */
    function getAllActiveTasks() {
        return state.tasks.filter(task => task.isActive);
    }

    /**
     * Toggle task commit for today
     */
    function toggleCommit(taskId) {
        const todayKey = today();
        
        if (!state.dayStates[todayKey]) {
            state.dayStates[todayKey] = { committedTaskIds: [], completedTaskIds: [], freezeUsed: false };
        }
        
        const dayState = state.dayStates[todayKey];
        const index = dayState.committedTaskIds.indexOf(taskId);
        
        if (index === -1) {
            // Add commit
            if (dayState.committedTaskIds.length >= MAX_COMMITS_PER_DAY) {
                showToast(`Maximum ${MAX_COMMITS_PER_DAY} commits per day`, 'warning');
                return;
            }
            dayState.committedTaskIds.push(taskId);
            playSound('commit');
            vibrate([10]);
            showToast('Task committed', 'success');
        } else {
            // Remove commit
            dayState.committedTaskIds.splice(index, 1);
            vibrate([10]);
            showToast('Commitment removed', 'warning');
        }
        
        saveState(state);
    }

    /**
     * Toggle task completion for today
     */
    function toggleComplete(taskId) {
        const todayKey = today();
        const task = state.tasks.find(t => t.id === taskId);
        if (!task) return;
        
        if (!state.dayStates[todayKey]) {
            state.dayStates[todayKey] = { committedTaskIds: [], completedTaskIds: [], freezeUsed: false };
        }
        
        const dayState = state.dayStates[todayKey];
        const index = dayState.completedTaskIds.indexOf(taskId);
        const previousStreak = state.streakState.globalCurrent;
        
        if (index === -1) {
            // Mark as complete
            dayState.completedTaskIds.push(taskId);
            
            // If one-time task, deactivate it
            if (task.scheduleType === 'once') {
                task.isActive = false;
            }
            
            playSound('complete');
            vibrate([10, 20, 10]);
            showToast('Task completed', 'success');
            updateTaskStreak(taskId);
            
            // Check for celebration after a short delay
            setTimeout(() => {
                checkCelebration();
                // Check for milestone
                const newStreak = state.streakState.globalCurrent;
                if (newStreak > previousStreak) {
                    checkMilestone(newStreak);
                }
            }, 100);
        } else {
            // Undo completion
            dayState.completedTaskIds.splice(index, 1);
            
            // If one-time task, reactivate it
            if (task.scheduleType === 'once') {
                task.isActive = true;
            }
            
            vibrate([10]);
            showToast('Completion undone', 'warning');
        }
        
        saveState(state);
        updateGlobalStreak();
    }

    /**
     * Check if task is committed today
     */
    function isCommittedToday(taskId) {
        const todayKey = today();
        const dayState = state.dayStates[todayKey];
        return dayState && dayState.committedTaskIds && dayState.committedTaskIds.includes(taskId);
    }

    /**
     * Check if task is completed today
     */
    function isCompletedToday(taskId) {
        const todayKey = today();
        const dayState = state.dayStates[todayKey];
        return dayState && dayState.completedTaskIds && dayState.completedTaskIds.includes(taskId);
    }

    /**
     * Get commit count for today
     */
    function getTodayCommitCount() {
        const todayKey = today();
        const dayState = state.dayStates[todayKey];
        return dayState && dayState.committedTaskIds ? dayState.committedTaskIds.length : 0;
    }

    // ===== Stats Calculation =====

    /**
     * Get completed task count for current week
     */
    function getCompletedThisWeek() {
        const currentWeekKey = getWeekKey(new Date());
        let count = 0;
        
        for (let i = 0; i < 7; i++) {
            const dayKey = daysAgo(i);
            if (getWeekKey(parseDate(dayKey)) === currentWeekKey) {
                const dayState = state.dayStates[dayKey];
                if (dayState && dayState.completedTaskIds) {
                    count += dayState.completedTaskIds.length;
                }
            }
        }
        
        return count;
    }

    /**
     * Get committed days count for current week
     */
    function getCommittedDaysThisWeek() {
        const currentWeekKey = getWeekKey(new Date());
        let count = 0;
        
        for (let i = 0; i < 7; i++) {
            const dayKey = daysAgo(i);
            if (getWeekKey(parseDate(dayKey)) === currentWeekKey) {
                const dayState = state.dayStates[dayKey];
                if (dayState && dayState.committedTaskIds && dayState.committedTaskIds.length > 0) {
                    count++;
                }
            }
        }
        
        return count;
    }

    // ===== Achievements =====

    /**
     * Compute the stats used to evaluate achievement unlock conditions
     */
    function computeAchievementStats() {
        let totalCompleted = 0;
        let everCommitted = false;
        let freezeUsedEver = false;
        let perfectDayEver = false;

        for (const key in state.dayStates) {
            const day = state.dayStates[key];
            const committed = day.committedTaskIds || [];
            const completed = day.completedTaskIds || [];
            totalCompleted += completed.length;
            if (committed.length > 0) everCommitted = true;
            if (day.freezeUsed) freezeUsedEver = true;
            if (committed.length > 0 && committed.every(id => completed.includes(id))) {
                perfectDayEver = true;
            }
        }

        return {
            taskCount: state.tasks.length,
            totalCompleted,
            everCommitted,
            freezeUsedEver,
            perfectDayEver,
            currentStreak: state.streakState.globalCurrent,
            bestStreak: state.streakState.globalBest,
            reflectionCount: Object.keys(reflections).length
        };
    }

    /**
     * Evaluate achievements. Newly-unlocked ones are recorded; when
     * `celebrate` is true they trigger a modal/toast/confetti.
     */
    function evaluateAchievements(celebrate = true) {
        if (!state.achievements) state.achievements = [];
        const stats = computeAchievementStats();
        const newlyUnlocked = [];

        ACHIEVEMENTS.forEach(ach => {
            if (!state.achievements.includes(ach.id) && ach.check(stats)) {
                state.achievements.push(ach.id);
                newlyUnlocked.push(ach);
            }
        });

        if (newlyUnlocked.length > 0) {
            saveState(state);
            if (celebrate) {
                // Queue celebrations so multiple unlocks don't overlap
                newlyUnlocked.forEach((ach, i) => {
                    setTimeout(() => showAchievementModal(ach), i * 400);
                });
            }
        }
    }

    /**
     * Show the achievement unlock modal
     */
    function showAchievementModal(ach) {
        document.getElementById('achievementIcon').textContent = ach.icon;
        document.getElementById('achievementTitle').textContent = ach.title;
        document.getElementById('achievementMessage').textContent = ach.desc;
        document.getElementById('achievementModal').classList.add('active');
        playSound('celebrate');
        vibrate([10, 40, 10]);
        showConfetti();
    }

    /**
     * Render the achievements grid in the Stats view
     */
    function renderAchievements() {
        const grid = document.getElementById('achievementsGrid');
        if (!grid) return;
        const unlocked = state.achievements || [];

        const countEl = document.getElementById('achievementCount');
        if (countEl) countEl.textContent = `${unlocked.length}/${ACHIEVEMENTS.length}`;

        grid.innerHTML = '';
        ACHIEVEMENTS.forEach(ach => {
            const isUnlocked = unlocked.includes(ach.id);
            const badge = document.createElement('div');
            badge.className = `achievement-badge ${isUnlocked ? 'unlocked' : 'locked'}`;
            badge.title = isUnlocked ? `${ach.title} — ${ach.desc}` : `Locked: ${ach.desc}`;
            badge.innerHTML = `
                <div class="achievement-badge-icon">${isUnlocked ? ach.icon : '🔒'}</div>
                <div class="achievement-badge-title">${ach.title}</div>
                <div class="achievement-badge-desc">${ach.desc}</div>
            `;
            grid.appendChild(badge);
        });
    }

    // ===== Rendering =====

    /**
     * Create task card HTML
     */
    function createTaskCard(task, showCommit = true, showDelete = true, enableDrag = false) {
        const completed = isCompletedToday(task.id);
        const committed = isCommittedToday(task.id);
        const taskStreak = state.taskStreaks[task.id];
        const categoryColor = CATEGORY_COLORS[task.category || 'none'];
        
        const card = document.createElement('div');
        card.className = `task-card ${completed ? 'completed' : ''}`;
        card.dataset.taskId = task.id;
        
        // Drag and drop attributes
        if (enableDrag) {
            card.draggable = true;
            card.addEventListener('dragstart', handleDragStart);
            card.addEventListener('dragend', handleDragEnd);
            card.addEventListener('dragover', handleDragOver);
            card.addEventListener('drop', handleDrop);
        }
        
        // Category indicator
        if (task.category && task.category !== 'none') {
            const categoryIndicator = document.createElement('div');
            categoryIndicator.className = 'task-category';
            categoryIndicator.style.background = categoryColor;
            card.appendChild(categoryIndicator);
        }
        
        // Checkbox
        const checkbox = document.createElement('div');
        checkbox.className = `task-checkbox ${completed ? 'checked' : ''}`;
        checkbox.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3">
            <polyline points="20 6 9 17 4 12"></polyline>
        </svg>`;
        checkbox.onclick = () => {
            card.classList.add('completing');
            toggleComplete(task.id);
            render();
        };
        
        // Content
        const content = document.createElement('div');
        content.className = 'task-content';
        
        const title = document.createElement('div');
        title.className = 'task-title';
        title.textContent = task.title;
        content.appendChild(title);
        
        // Notes preview (if exists)
        if (task.notes && task.notes.trim()) {
            const notes = document.createElement('div');
            notes.className = 'task-notes';
            notes.textContent = task.notes;
            content.appendChild(notes);
        }
        
        const meta = document.createElement('div');
        meta.className = 'task-meta';
        
        // Schedule badge
        const scheduleBadge = document.createElement('span');
        scheduleBadge.className = `task-badge ${task.scheduleType}`;
        if (task.scheduleType === 'once') {
            scheduleBadge.textContent = 'One-time';
        } else if (task.scheduleType === 'daily') {
            scheduleBadge.textContent = 'Daily';
        } else {
            const days = task.weeklyDays.map(d => DAY_NAMES[d].substring(0, 2)).join(', ');
            scheduleBadge.textContent = days;
        }
        meta.appendChild(scheduleBadge);
        
        // Time estimate
        if (task.estimate && task.estimate > 0) {
            const timeBadge = document.createElement('span');
            timeBadge.className = 'task-time';
            if (task.estimate >= 60) {
                timeBadge.textContent = `${Math.floor(task.estimate / 60)}h${task.estimate % 60 > 0 ? ` ${task.estimate % 60}m` : ''}`;
            } else {
                timeBadge.textContent = `${task.estimate}m`;
            }
            meta.appendChild(timeBadge);
        }
        
        // Streak badge for repeating tasks
        if (task.scheduleType !== 'once' && taskStreak && taskStreak.current > 0) {
            const streakBadge = document.createElement('span');
            streakBadge.className = 'task-badge streak';
            streakBadge.textContent = `${taskStreak.current} day streak`;
            meta.appendChild(streakBadge);
        }

        content.appendChild(meta);

        // Actions
        const actions = document.createElement('div');
        actions.className = 'task-actions';
        
        // Edit button
        const editBtn = document.createElement('button');
        editBtn.className = 'task-action-btn edit-btn';
        editBtn.innerHTML = '✎';
        editBtn.title = 'Edit task';
        editBtn.onclick = (e) => {
            e.stopPropagation();
            openEditModal(task);
        };
        actions.appendChild(editBtn);
        
        if (showCommit && !completed) {
            const commitBtn = document.createElement('button');
            commitBtn.className = `task-action-btn commit-btn ${committed ? 'committed' : ''}`;
            commitBtn.innerHTML = committed ? '★' : '☆';
            commitBtn.title = committed ? 'Remove commitment' : 'Commit to this task';
            commitBtn.onclick = (e) => {
                e.stopPropagation();
                toggleCommit(task.id);
                render();
            };
            actions.appendChild(commitBtn);
        }
        
        if (completed) {
            const undoBtn = document.createElement('button');
            undoBtn.className = 'task-action-btn undo-btn';
            undoBtn.innerHTML = '↺';
            undoBtn.title = 'Undo completion';
            undoBtn.onclick = (e) => {
                e.stopPropagation();
                toggleComplete(task.id);
                render();
            };
            actions.appendChild(undoBtn);
        }
        
        if (showDelete) {
            const deleteBtn = document.createElement('button');
            deleteBtn.className = 'task-action-btn delete-btn';
            deleteBtn.innerHTML = '−';
            deleteBtn.title = 'Delete task';
            deleteBtn.onclick = (e) => {
                e.stopPropagation();
                if (confirm('Delete this task?')) {
                    deleteTask(task.id);
                    render();
                }
            };
            actions.appendChild(deleteBtn);
        }
        
        card.appendChild(checkbox);
        card.appendChild(content);
        card.appendChild(actions);
        
        // Touch gestures for mobile
        setupSwipeGestures(card, task.id);
        
        return card;
    }

    /**
     * Open edit modal for a task
     */
    function openEditModal(task) {
        editingTaskId = task.id;
        
        document.getElementById('modalTitle').textContent = 'Edit Task';
        document.getElementById('submitTask').textContent = 'Save Changes';
        document.getElementById('editTaskId').value = task.id;
        document.getElementById('taskTitle').value = task.title;
        document.getElementById('taskNotes').value = task.notes || '';
        document.getElementById('taskEstimate').value = task.estimate || 0;
        
        // Set schedule type
        const scheduleRadio = document.querySelector(`input[name="schedule"][value="${task.scheduleType}"]`);
        if (scheduleRadio) scheduleRadio.checked = true;
        
        // Show/hide weekly days
        document.getElementById('weeklyDays').style.display = task.scheduleType === 'weekly' ? 'block' : 'none';
        
        // Set weekly days
        document.querySelectorAll('#weeklyDays input').forEach(cb => {
            cb.checked = task.weeklyDays && task.weeklyDays.includes(parseInt(cb.value));
        });
        
        // Set category
        document.querySelectorAll('.category-btn').forEach(btn => {
            btn.classList.toggle('active', btn.dataset.category === (task.category || 'none'));
        });
        
        // Set estimate
        document.querySelectorAll('.estimate-btn').forEach(btn => {
            btn.classList.toggle('active', parseInt(btn.dataset.minutes) === (task.estimate || 0));
        });
        
        showModal();
    }

    // ===== Drag and Drop =====
    function handleDragStart(e) {
        draggedTaskId = e.target.dataset.taskId;
        e.target.classList.add('dragging');
        e.dataTransfer.effectAllowed = 'move';
    }

    function handleDragEnd(e) {
        e.target.classList.remove('dragging');
        document.querySelectorAll('.task-card').forEach(card => {
            card.classList.remove('drag-over');
        });
        draggedTaskId = null;
    }

    function handleDragOver(e) {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        
        const card = e.target.closest('.task-card');
        if (card && card.dataset.taskId !== draggedTaskId) {
            document.querySelectorAll('.task-card').forEach(c => c.classList.remove('drag-over'));
            card.classList.add('drag-over');
        }
    }

    function handleDrop(e) {
        e.preventDefault();
        const card = e.target.closest('.task-card');
        if (card && draggedTaskId && card.dataset.taskId !== draggedTaskId) {
            reorderTasks(draggedTaskId, card.dataset.taskId);
            render();
        }
    }

    // ===== Swipe Gestures =====
    function setupSwipeGestures(element, taskId) {
        let startX = 0;
        let startY = 0;
        let currentX = 0;
        
        element.addEventListener('touchstart', (e) => {
            startX = e.touches[0].clientX;
            startY = e.touches[0].clientY;
        }, { passive: true });
        
        element.addEventListener('touchmove', (e) => {
            currentX = e.touches[0].clientX;
            const diffX = currentX - startX;
            const diffY = Math.abs(e.touches[0].clientY - startY);
            
            // Only handle horizontal swipes
            if (diffY < 30 && Math.abs(diffX) > 20) {
                element.style.transform = `translateX(${diffX * 0.3}px)`;
            }
        }, { passive: true });
        
        element.addEventListener('touchend', (e) => {
            const diffX = currentX - startX;
            element.style.transform = '';
            
            if (diffX > 80) {
                // Swipe right - complete
                toggleComplete(taskId);
                render();
            } else if (diffX < -80) {
                // Swipe left - delete
                if (confirm('Delete this task?')) {
                    deleteTask(taskId);
                    render();
                }
            }
        }, { passive: true });
    }

    /**
     * Render calendar strip
     */
    function renderCalendar() {
        const container = document.getElementById('calendarStrip');
        container.innerHTML = '';
        
        for (let i = 6; i >= 0; i--) {
            const dayKey = daysAgo(i);
            const date = parseDate(dayKey);
            const dayState = state.dayStates[dayKey];
            
            const isToday = i === 0;
            const hadCommits = dayState && dayState.committedTaskIds && dayState.committedTaskIds.length > 0;
            const completedCommit = dayCountsForStreak(dayKey);
            const freezeUsed = dayState && dayState.freezeUsed;
            
            let statusClass = '';
            let statusSymbol = '';
            
            if (freezeUsed && !completedCommit) {
                statusClass = 'frozen';
                statusSymbol = '❄';
            } else if (completedCommit) {
                statusClass = 'completed';
                statusSymbol = '✓';
            } else if (hadCommits && !isToday) {
                statusClass = 'missed';
                statusSymbol = '✗';
            } else if (hadCommits) {
                statusClass = 'committed';
                statusSymbol = '○';
            }
            
            const dayEl = document.createElement('div');
            dayEl.className = `calendar-day ${isToday ? 'today' : ''}`;
            dayEl.innerHTML = `
                <span class="day-name">${DAY_NAMES[date.getDay()]}</span>
                <span class="day-num">${date.getDate()}</span>
                <span class="day-status ${statusClass}">${statusSymbol}</span>
            `;
            
            container.appendChild(dayEl);
        }
    }

    /**
     * Render stats
     */
    function renderStats() {
        document.getElementById('globalStreak').textContent = state.streakState.globalCurrent;
        document.getElementById('globalBest').textContent = `Best: ${state.streakState.globalBest}`;
        document.getElementById('completedThisWeek').textContent = getCompletedThisWeek();
        document.getElementById('committedDaysThisWeek').textContent = getCommittedDaysThisWeek();
        document.getElementById('freezesRemaining').textContent = state.streakState.freezesRemainingThisWeek;
        
        // Update freeze button state
        const freezeBtn = document.getElementById('useFreezeBtn');
        const yesterdayKey = yesterday();
        const yesterdayState = state.dayStates[yesterdayKey];
        const hadCommits = yesterdayState && yesterdayState.committedTaskIds && yesterdayState.committedTaskIds.length > 0;
        const alreadyKept = dayCountsForStreak(yesterdayKey);
        const canUseFreeze = state.streakState.freezesRemainingThisWeek > 0 && hadCommits && !alreadyKept;
        
        freezeBtn.disabled = !canUseFreeze;
    }

    /**
     * Render Today view
     */
    function renderTodayView() {
        const todayKey = today();
        const dayState = state.dayStates[todayKey] || { committedTaskIds: [], completedTaskIds: [] };
        const tasksDueToday = getTasksDueToday();
        
        // Update commit count
        document.getElementById('commitCount').textContent = `(${getTodayCommitCount()}/${MAX_COMMITS_PER_DAY})`;
        
        // Render committed tasks
        const committedContainer = document.getElementById('committedTasks');
        committedContainer.innerHTML = '';
        
        const committedTasks = tasksDueToday.filter(t => dayState.committedTaskIds.includes(t.id));
        
        if (committedTasks.length === 0) {
            committedContainer.innerHTML = `
                <div class="empty-state">
                    <span class="empty-state-icon">🎯</span>
                    <div class="empty-state-title">No tasks committed</div>
                    <div class="empty-state-subtitle">Commit 1–3 tasks below to focus your day</div>
                </div>
            `;
        } else {
            // Add progress ring
            const completedCommits = committedTasks.filter(t => isCompletedToday(t.id)).length;
            const progressHtml = createProgressRing(completedCommits, committedTasks.length);
            const progressDiv = document.createElement('div');
            progressDiv.innerHTML = progressHtml;
            progressDiv.style.marginBottom = '12px';
            committedContainer.appendChild(progressDiv.firstElementChild);
            
            committedTasks.forEach(task => {
                committedContainer.appendChild(createTaskCard(task, false, false));
            });
        }
        
        // Render today's tasks (non-committed)
        const todayContainer = document.getElementById('todayTasks');
        todayContainer.innerHTML = '';
        
        const uncommittedTasks = tasksDueToday.filter(t => !dayState.committedTaskIds.includes(t.id));
        
        if (uncommittedTasks.length === 0 && committedTasks.length === 0) {
            todayContainer.innerHTML = `
                <div class="empty-state">
                    <span class="empty-state-icon">📝</span>
                    <div class="empty-state-title">No tasks due today</div>
                    <div class="empty-state-subtitle">Press <strong>N</strong> or tap + to add your first task</div>
                </div>
            `;
        } else if (uncommittedTasks.length === 0) {
            todayContainer.innerHTML = `
                <div class="empty-state">
                    <span class="empty-state-icon">✨</span>
                    <div class="empty-state-title">All tasks committed</div>
                    <div class="empty-state-subtitle">Focus on completing your committed tasks above</div>
                </div>
            `;
        } else {
            uncommittedTasks.forEach(task => {
                todayContainer.appendChild(createTaskCard(task, true, true));
            });
        }
    }

    /**
     * Render All Tasks view
     */
    function renderAllView() {
        const container = document.getElementById('allTasks');
        container.innerHTML = '';
        
        let tasks = getAllActiveTasks();
        
        // Sort by task order if available
        if (state.taskOrder && state.taskOrder.length > 0) {
            tasks.sort((a, b) => {
                const aIndex = state.taskOrder.indexOf(a.id);
                const bIndex = state.taskOrder.indexOf(b.id);
                return (aIndex === -1 ? 999 : aIndex) - (bIndex === -1 ? 999 : bIndex);
            });
        }
        
        if (tasks.length === 0) {
            container.innerHTML = `
                <div class="empty-state">
                    <span class="empty-state-icon">🚀</span>
                    <div class="empty-state-title">No tasks yet</div>
                    <div class="empty-state-subtitle">Press <strong>N</strong> or tap + to create your first task</div>
                </div>
            `;
        } else {
            tasks.forEach(task => {
                container.appendChild(createTaskCard(task, false, true, true));
            });
        }
    }

    /**
     * Render Stats view
     */
    function renderStatsView() {
        renderWeeklyChart();
        renderMonthlyHeatmap();
        renderCategoryStats();
        renderStreakStats();
        renderAchievements();
    }

    function renderWeeklyChart() {
        const container = document.getElementById('weeklyChart');
        if (!container) return;
        container.innerHTML = '';
        
        const weekData = [];
        for (let i = 6; i >= 0; i--) {
            const dayKey = daysAgo(i);
            const dayState = state.dayStates[dayKey];
            const completed = dayState && dayState.completedTaskIds ? dayState.completedTaskIds.length : 0;
            weekData.push({
                day: DAY_NAMES[parseDate(dayKey).getDay()],
                count: completed
            });
        }
        
        const maxCount = Math.max(...weekData.map(d => d.count), 1);
        
        weekData.forEach(data => {
            const barDay = document.createElement('div');
            barDay.className = 'bar-day';
            
            const bar = document.createElement('div');
            bar.className = 'bar';
            bar.style.height = `${(data.count / maxCount) * 100}%`;
            
            const label = document.createElement('span');
            label.className = 'bar-label';
            label.textContent = data.day;
            
            barDay.appendChild(bar);
            barDay.appendChild(label);
            container.appendChild(barDay);
        });
    }

    function renderMonthlyHeatmap() {
        const container = document.getElementById('monthlyHeatmap');
        if (!container) return;
        container.innerHTML = '';
        
        for (let i = 29; i >= 0; i--) {
            const dayKey = daysAgo(i);
            const dayState = state.dayStates[dayKey];
            const completed = dayState && dayState.completedTaskIds ? dayState.completedTaskIds.length : 0;
            
            const dayEl = document.createElement('div');
            dayEl.className = 'heatmap-day';
            
            if (completed >= 4) dayEl.classList.add('level-4');
            else if (completed >= 3) dayEl.classList.add('level-3');
            else if (completed >= 2) dayEl.classList.add('level-2');
            else if (completed >= 1) dayEl.classList.add('level-1');
            
            dayEl.title = `${parseDate(dayKey).toLocaleDateString()}: ${completed} completed`;
            container.appendChild(dayEl);
        }
    }

    function renderCategoryStats() {
        const container = document.getElementById('categoryStats');
        if (!container) return;
        container.innerHTML = '';
        
        const categoryCounts = { work: 0, health: 0, personal: 0, learning: 0 };
        let total = 0;
        
        // Count completed tasks by category
        for (const dateKeyStr in state.dayStates) {
            const dayState = state.dayStates[dateKeyStr];
            if (dayState.completedTaskIds) {
                dayState.completedTaskIds.forEach(taskId => {
                    const task = state.tasks.find(t => t.id === taskId);
                    if (task && task.category && categoryCounts.hasOwnProperty(task.category)) {
                        categoryCounts[task.category]++;
                        total++;
                    }
                });
            }
        }
        
        Object.entries(categoryCounts).forEach(([category, count]) => {
            const stat = document.createElement('div');
            stat.className = 'category-stat';
            
            const percentage = total > 0 ? (count / total) * 100 : 0;
            
            stat.innerHTML = `
                <div class="category-color" style="background: ${CATEGORY_COLORS[category]}"></div>
                <span class="category-name">${category.charAt(0).toUpperCase() + category.slice(1)}</span>
                <div class="category-bar-container">
                    <div class="category-bar" style="width: ${percentage}%; background: ${CATEGORY_COLORS[category]}"></div>
                </div>
                <span class="category-count">${count}</span>
            `;
            
            container.appendChild(stat);
        });
    }

    function renderStreakStats() {
        const container = document.getElementById('streakStats');
        if (!container) return;
        
        const totalCompleted = Object.values(state.dayStates).reduce((sum, day) => {
            return sum + (day.completedTaskIds ? day.completedTaskIds.length : 0);
        }, 0);
        
        const activeDays = Object.keys(state.dayStates).filter(key => {
            const day = state.dayStates[key];
            return day.completedTaskIds && day.completedTaskIds.length > 0;
        }).length;
        
        container.innerHTML = `
            <div class="streak-stat">
                <div class="streak-stat-value">${state.streakState.globalCurrent}</div>
                <div class="streak-stat-label">Current Streak</div>
            </div>
            <div class="streak-stat">
                <div class="streak-stat-value">${state.streakState.globalBest}</div>
                <div class="streak-stat-label">Best Streak</div>
            </div>
            <div class="streak-stat">
                <div class="streak-stat-value">${totalCompleted}</div>
                <div class="streak-stat-label">Total Completed</div>
            </div>
            <div class="streak-stat">
                <div class="streak-stat-value">${activeDays}</div>
                <div class="streak-stat-label">Active Days</div>
            </div>
        `;
    }

    /**
     * Render History view
     */
    function renderHistoryView() {
        const container = document.getElementById('historyList');
        container.innerHTML = '';
        
        for (let i = 1; i <= 14; i++) {
            const dayKey = daysAgo(i);
            const date = parseDate(dayKey);
            const dayState = state.dayStates[dayKey];
            
            const dayEl = document.createElement('div');
            dayEl.className = 'history-day';
            
            // Header
            const header = document.createElement('div');
            header.className = 'history-day-header';
            
            const dateStr = document.createElement('span');
            dateStr.className = 'history-date';
            dateStr.textContent = `${DAY_NAMES[date.getDay()]}, ${date.toLocaleDateString()}`;
            
            const status = document.createElement('span');
            status.className = 'history-status';
            
            if (dayState && dayState.freezeUsed) {
                status.className += ' frozen';
                status.textContent = 'Frozen';
            } else if (dayCountsForStreak(dayKey)) {
                status.className += ' completed';
                status.textContent = 'Completed';
            } else if (dayState && dayState.committedTaskIds && dayState.committedTaskIds.length > 0) {
                status.className += ' missed';
                status.textContent = 'Missed';
            } else {
                status.textContent = 'No commits';
            }
            
            header.appendChild(dateStr);
            header.appendChild(status);
            dayEl.appendChild(header);
            
            // Tasks completed that day
            if (dayState && dayState.completedTaskIds && dayState.completedTaskIds.length > 0) {
                const tasksDiv = document.createElement('div');
                tasksDiv.className = 'history-tasks';
                
                dayState.completedTaskIds.forEach(taskId => {
                    const task = state.tasks.find(t => t.id === taskId);
                    const taskEl = document.createElement('span');
                    taskEl.className = 'history-task completed';
                    taskEl.textContent = task ? task.title : 'Deleted task';
                    tasksDiv.appendChild(taskEl);
                });
                
                dayEl.appendChild(tasksDiv);
            }
            
            container.appendChild(dayEl);
        }
    }

    /**
     * Main render function
     */
    function render() {
        checkWeeklyFreezeReset();
        evaluateAchievements(true);
        renderCalendar();
        renderStats();
        
        // Render current view
        switch (currentView) {
            case 'today':
                renderTodayView();
                break;
            case 'all':
                renderAllView();
                break;
            case 'stats':
                renderStatsView();
                break;
            case 'history':
                renderHistoryView();
                break;
        }
    }

    // ===== UI Helpers =====

    /**
     * Show toast notification
     */
    function showToast(message, type = 'success') {
        const container = document.getElementById('toastContainer');
        const toast = document.createElement('div');
        toast.className = `toast ${type}`;
        toast.textContent = message;
        container.appendChild(toast);
        
        setTimeout(() => {
            toast.style.opacity = '0';
            toast.style.transform = 'translateY(10px)';
            setTimeout(() => toast.remove(), 300);
        }, 2500);
    }

    /**
     * Show confetti celebration
     */
    function showConfetti() {
        const container = document.getElementById('confettiContainer');
        const confettiCount = 50;
        
        for (let i = 0; i < confettiCount; i++) {
            const confetti = document.createElement('div');
            confetti.className = 'confetti';
            confetti.style.left = Math.random() * 100 + '%';
            confetti.style.backgroundColor = CONFETTI_COLORS[Math.floor(Math.random() * CONFETTI_COLORS.length)];
            confetti.style.animationDelay = Math.random() * 0.5 + 's';
            confetti.style.animationDuration = (2 + Math.random() * 2) + 's';
            container.appendChild(confetti);
            
            setTimeout(() => confetti.remove(), 4000);
        }
    }

    /**
     * Check if celebration should trigger
     */
    function checkCelebration() {
        const todayKey = today();
        const dayState = state.dayStates[todayKey];
        if (!dayState) return;
        
        const committed = dayState.committedTaskIds || [];
        const completed = dayState.completedTaskIds || [];
        
        // Check if all committed tasks are completed
        if (committed.length > 0 && committed.every(id => completed.includes(id))) {
            // Only celebrate once per completion state
            const celebrationKey = `celebrated_${todayKey}_${committed.length}`;
            if (!sessionStorage.getItem(celebrationKey)) {
                sessionStorage.setItem(celebrationKey, 'true');
                playSound('celebrate');
                setTimeout(showConfetti, 300);
            }
        }
    }

    /**
     * Check for streak milestones
     */
    function checkMilestone(streak) {
        if (MILESTONES.includes(streak)) {
            const milestoneKey = `milestone_${streak}`;
            if (!localStorage.getItem(milestoneKey)) {
                localStorage.setItem(milestoneKey, 'true');
                showMilestoneModal(streak);
            }
        }
    }

    /**
     * Show milestone celebration modal
     */
    function showMilestoneModal(days) {
        const icon = document.getElementById('milestoneIcon');
        const title = document.getElementById('milestoneTitle');
        const message = document.getElementById('milestoneMessage');
        
        let emoji = '🏆';
        let titleText = 'Amazing!';
        let messageText = '';
        
        if (days >= 365) {
            emoji = '🏅';
            titleText = 'Legendary!';
            messageText = `One full year of consistency! You've achieved what most only dream of. You're unstoppable!`;
        } else if (days >= 100) {
            emoji = '💎';
            titleText = 'Incredible!';
            messageText = `100 days! You've built an unbreakable habit. Your dedication is inspiring!`;
        } else if (days >= 30) {
            emoji = '🔥';
            titleText = 'On Fire!';
            messageText = `30 days of consistency! You've officially made this a habit. Keep the fire burning!`;
        } else if (days >= 7) {
            emoji = '⭐';
            titleText = 'First Week!';
            messageText = `7 days strong! You're building momentum. The first week is always the hardest!`;
        } else {
            messageText = `${days} days of consistency! Keep up the great work!`;
        }
        
        icon.textContent = emoji;
        title.textContent = titleText;
        message.textContent = messageText;
        
        document.getElementById('milestoneModal').classList.add('active');
        showConfetti();
        playSound('celebrate');
    }

    /**
     * Create progress ring SVG
     */
    function createProgressRing(completed, total) {
        const radius = 20;
        const circumference = 2 * Math.PI * radius;
        const progress = total > 0 ? (completed / total) : 0;
        const offset = circumference - (progress * circumference);
        
        return `
            <div class="progress-ring-container">
                <svg class="progress-ring" width="48" height="48" viewBox="0 0 48 48">
                    <circle class="progress-ring-bg" cx="24" cy="24" r="${radius}"/>
                    <circle class="progress-ring-fill" cx="24" cy="24" r="${radius}"
                        stroke-dasharray="${circumference}"
                        stroke-dashoffset="${offset}"/>
                </svg>
                <span class="progress-ring-text">${completed}/${total}</span>
            </div>
        `;
    }

    /**
     * Show/hide modal
     */
    function showModal() {
        document.getElementById('taskModal').classList.add('active');
        document.getElementById('taskTitle').focus();
    }

    function hideModal() {
        document.getElementById('taskModal').classList.remove('active');
        document.getElementById('taskForm').reset();
        document.getElementById('weeklyDays').style.display = 'none';
        
        // Reset modal to "New Task" state
        editingTaskId = null;
        document.getElementById('modalTitle').textContent = 'New Task';
        document.getElementById('submitTask').textContent = 'Add Task';
        document.getElementById('editTaskId').value = '';
        
        // Reset category and estimate buttons
        document.querySelectorAll('.category-btn').forEach(btn => {
            btn.classList.toggle('active', btn.dataset.category === 'none');
        });
        document.querySelectorAll('.estimate-btn').forEach(btn => {
            btn.classList.toggle('active', btn.dataset.minutes === '0');
        });
    }

    // ===== Pomodoro Timer =====
    function initPomodoro() {
        const widget = document.getElementById('pomodoroWidget');
        const toggle = document.getElementById('pomodoroToggle');
        const closeBtn = document.getElementById('pomodoroClose');
        const startBtn = document.getElementById('pomodoroStart');
        const resetBtn = document.getElementById('pomodoroReset');
        const modeButtons = document.querySelectorAll('.pomodoro-mode');
        
        toggle.onclick = () => {
            widget.classList.toggle('active');
        };
        
        closeBtn.onclick = () => {
            widget.classList.remove('active');
        };
        
        startBtn.onclick = () => {
            if (pomodoroState.isRunning) {
                pausePomodoro();
            } else {
                startPomodoro();
            }
        };
        
        resetBtn.onclick = () => {
            resetPomodoro();
        };
        
        modeButtons.forEach(btn => {
            btn.onclick = () => {
                modeButtons.forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
                setPomodoroDuration(parseInt(btn.dataset.minutes));
            };
        });
        
        updatePomodoroDisplay();
    }

    function startPomodoro() {
        pomodoroState.isRunning = true;
        document.getElementById('pomodoroStart').textContent = '⏸';
        
        pomodoroState.intervalId = setInterval(() => {
            if (pomodoroState.timeRemaining > 0) {
                pomodoroState.timeRemaining--;
                updatePomodoroDisplay();
                
                if (pomodoroState.timeRemaining <= 0) {
                    completePomodoro();
                }
            }
        }, 1000);
    }

    function pausePomodoro() {
        pomodoroState.isRunning = false;
        document.getElementById('pomodoroStart').textContent = '▶';
        
        if (pomodoroState.intervalId) {
            clearInterval(pomodoroState.intervalId);
            pomodoroState.intervalId = null;
        }
    }

    function resetPomodoro() {
        pausePomodoro();
        pomodoroState.timeRemaining = pomodoroState.totalTime;
        updatePomodoroDisplay();
    }

    function setPomodoroDuration(minutes) {
        pausePomodoro();
        pomodoroState.totalTime = minutes * 60;
        pomodoroState.timeRemaining = pomodoroState.totalTime;
        updatePomodoroDisplay();
    }

    function completePomodoro() {
        pausePomodoro();
        playSound('celebrate');
        vibrate([100, 50, 100, 50, 100]);
        showToast('Focus session complete! Take a break.', 'success');
        showConfetti();
    }

    function updatePomodoroDisplay() {
        const minutes = Math.floor(pomodoroState.timeRemaining / 60);
        const seconds = pomodoroState.timeRemaining % 60;
        
        document.getElementById('pomodoroTime').textContent = 
            `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
        
        // Update ring
        const ring = document.getElementById('pomodoroRing');
        const circumference = 2 * Math.PI * 54;
        const progress = pomodoroState.totalTime > 0 
            ? pomodoroState.timeRemaining / pomodoroState.totalTime 
            : 0;
        ring.style.strokeDasharray = circumference;
        ring.style.strokeDashoffset = circumference * (1 - progress);
    }

    // ===== Daily Reflection =====
    function showReflectionModal() {
        const todayKey = today();
        const dayState = state.dayStates[todayKey];
        const summary = document.getElementById('reflectionSummary');
        
        // Show today's summary
        if (dayState && dayState.completedTaskIds && dayState.completedTaskIds.length > 0) {
            const completedTasks = dayState.completedTaskIds
                .map(id => state.tasks.find(t => t.id === id))
                .filter(t => t)
                .map(t => `<li>${t.title}</li>`)
                .join('');
            
            summary.innerHTML = `
                <h4>Today's Completed Tasks</h4>
                <ul>${completedTasks}</ul>
            `;
            summary.style.display = 'block';
        } else {
            summary.style.display = 'none';
        }
        
        // Load existing reflection if any
        const existingReflection = reflections[todayKey];
        if (existingReflection) {
            document.getElementById('reflectionWins').value = existingReflection.wins || '';
            document.getElementById('reflectionChallenges').value = existingReflection.challenges || '';
            document.getElementById('reflectionTomorrow').value = existingReflection.tomorrow || '';
            document.getElementById('reflectionMood').value = existingReflection.mood || '';
            
            document.querySelectorAll('.mood-btn').forEach(btn => {
                btn.classList.toggle('active', btn.dataset.mood === existingReflection.mood);
            });
        }
        
        document.getElementById('reflectionModal').classList.add('active');
    }

    function hideReflectionModal() {
        document.getElementById('reflectionModal').classList.remove('active');
        document.getElementById('reflectionForm').reset();
        document.querySelectorAll('.mood-btn').forEach(btn => btn.classList.remove('active'));
    }

    function saveReflection() {
        const todayKey = today();
        
        reflections[todayKey] = {
            wins: document.getElementById('reflectionWins').value,
            challenges: document.getElementById('reflectionChallenges').value,
            tomorrow: document.getElementById('reflectionTomorrow').value,
            mood: document.getElementById('reflectionMood').value,
            timestamp: new Date().toISOString()
        };
        
        saveReflections(reflections);
        hideReflectionModal();
        showToast('Reflection saved', 'success');
    }

    // ===== Settings =====
    function applyTheme(theme) {
        if (theme === 'system') {
            document.documentElement.removeAttribute('data-theme');
        } else {
            document.documentElement.setAttribute('data-theme', theme);
        }
        
        // Update theme icon
        const themeIcon = document.querySelector('.theme-icon');
        if (themeIcon) {
            const isDark = theme === 'dark' || 
                (theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
            themeIcon.textContent = isDark ? '☀️' : '🌙';
        }
    }

    function applyAccentColor(color) {
        const root = document.documentElement.style;
        root.setProperty('--primary', color);
        root.setProperty('--primary-dark', shadeColor(color, -18));
        root.setProperty('--primary-light', hexToRgba(color, 0.14));
    }

    /**
     * Darken/lighten a hex color by a percentage (-100..100)
     */
    function shadeColor(hex, percent) {
        const n = parseInt(hex.replace('#', ''), 16);
        const amt = Math.round(2.55 * percent);
        const clamp = v => Math.max(0, Math.min(255, v));
        const r = clamp((n >> 16) + amt);
        const g = clamp(((n >> 8) & 0xff) + amt);
        const b = clamp((n & 0xff) + amt);
        return '#' + ((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1);
    }

    /**
     * Convert a hex color to an rgba() string with the given alpha
     */
    function hexToRgba(hex, alpha) {
        const n = parseInt(hex.replace('#', ''), 16);
        return `rgba(${n >> 16}, ${(n >> 8) & 0xff}, ${n & 0xff}, ${alpha})`;
    }

    function initSettings() {
        applyTheme(settings.theme);
        applyAccentColor(settings.accentColor);
        
        // Theme select
        const themeSelect = document.getElementById('themeSelect');
        if (themeSelect) {
            themeSelect.value = settings.theme;
            themeSelect.onchange = (e) => {
                settings.theme = e.target.value;
                saveSettings(settings);
                applyTheme(settings.theme);
            };
        }
        
        // Theme toggle button
        const themeToggle = document.getElementById('themeToggle');
        if (themeToggle) {
            themeToggle.onclick = () => {
                const currentIsDark = document.documentElement.getAttribute('data-theme') === 'dark' ||
                    (settings.theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
                settings.theme = currentIsDark ? 'light' : 'dark';
                saveSettings(settings);
                applyTheme(settings.theme);
                if (themeSelect) themeSelect.value = settings.theme;
            };
        }
        
        // Sound toggle
        const soundToggle = document.getElementById('soundToggle');
        if (soundToggle) {
            soundToggle.checked = settings.soundEnabled;
            soundToggle.onchange = (e) => {
                settings.soundEnabled = e.target.checked;
                saveSettings(settings);
            };
        }
        
        // Haptic toggle
        const hapticToggle = document.getElementById('hapticToggle');
        if (hapticToggle) {
            hapticToggle.checked = settings.hapticEnabled;
            hapticToggle.onchange = (e) => {
                settings.hapticEnabled = e.target.checked;
                saveSettings(settings);
            };
        }
        
        // Accent color picker
        document.querySelectorAll('.color-swatch').forEach(swatch => {
            if (swatch.dataset.color === settings.accentColor) {
                swatch.classList.add('active');
            }
            swatch.onclick = () => {
                document.querySelectorAll('.color-swatch').forEach(s => s.classList.remove('active'));
                swatch.classList.add('active');
                settings.accentColor = swatch.dataset.color;
                saveSettings(settings);
                applyAccentColor(settings.accentColor);
            };
        });
    }

    // ===== Data Export/Import =====
    function exportData() {
        const exportObj = {
            version: 1,
            exportDate: new Date().toISOString(),
            state: state,
            settings: settings,
            reflections: reflections
        };
        
        const blob = new Blob([JSON.stringify(exportObj, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        
        const a = document.createElement('a');
        a.href = url;
        a.download = `streak-backup-${today()}.json`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        
        showToast('Data exported successfully', 'success');
    }

    function importData(file) {
        const reader = new FileReader();
        reader.onload = (e) => {
            try {
                const importObj = JSON.parse(e.target.result);
                
                if (importObj.state) {
                    state = { ...getDefaultState(), ...importObj.state };
                    saveState(state);
                }
                
                if (importObj.settings) {
                    settings = { ...getDefaultSettings(), ...importObj.settings };
                    saveSettings(settings);
                    initSettings();
                }
                
                if (importObj.reflections) {
                    reflections = importObj.reflections;
                    saveReflections(reflections);
                }
                
                render();
                showToast('Data imported successfully', 'success');
            } catch (err) {
                showToast('Invalid backup file', 'error');
            }
        };
        reader.readAsText(file);
    }

    function clearAllData() {
        if (confirm('Are you sure you want to delete all data? This cannot be undone.')) {
            localStorage.removeItem(STORAGE_KEY);
            localStorage.removeItem(SETTINGS_KEY);
            localStorage.removeItem(REFLECTIONS_KEY);
            
            state = getDefaultState();
            settings = getDefaultSettings();
            reflections = {};
            
            initSettings();
            render();
            showToast('All data cleared', 'success');
        }
    }

    /**
     * Switch view
     */
    function switchView(view) {
        currentView = view;
        
        // Update tab buttons
        document.querySelectorAll('.tab-btn').forEach(btn => {
            btn.classList.toggle('active', btn.dataset.view === view);
        });
        
        // Update view sections
        document.querySelectorAll('.view').forEach(v => {
            v.classList.toggle('active', v.id === `${view}View`);
        });
        
        render();
    }

    // ===== Event Handlers =====

    function initEventHandlers() {
        // Add task button
        document.getElementById('addTaskBtn').onclick = showModal;
        
        // Close modal
        document.getElementById('closeModal').onclick = hideModal;
        document.getElementById('cancelTask').onclick = hideModal;
        
        // Click outside modal to close
        document.getElementById('taskModal').onclick = (e) => {
            if (e.target.id === 'taskModal') hideModal();
        };
        
        // Settings modal
        const settingsBtn = document.getElementById('settingsBtn');
        const settingsModal = document.getElementById('settingsModal');
        const closeSettings = document.getElementById('closeSettings');
        
        if (settingsBtn) {
            settingsBtn.onclick = () => settingsModal.classList.add('active');
        }
        if (closeSettings) {
            closeSettings.onclick = () => settingsModal.classList.remove('active');
        }
        if (settingsModal) {
            settingsModal.onclick = (e) => {
                if (e.target === settingsModal) settingsModal.classList.remove('active');
            };
        }
        
        // Reflection modal
        const closeReflection = document.getElementById('closeReflection');
        const skipReflection = document.getElementById('skipReflection');
        const reflectionModal = document.getElementById('reflectionModal');
        
        if (closeReflection) closeReflection.onclick = hideReflectionModal;
        if (skipReflection) skipReflection.onclick = hideReflectionModal;
        if (reflectionModal) {
            reflectionModal.onclick = (e) => {
                if (e.target === reflectionModal) hideReflectionModal();
            };
        }
        
        // Reflection form
        const reflectionForm = document.getElementById('reflectionForm');
        if (reflectionForm) {
            reflectionForm.onsubmit = (e) => {
                e.preventDefault();
                saveReflection();
            };
        }
        
        // Mood buttons
        document.querySelectorAll('.mood-btn').forEach(btn => {
            btn.onclick = () => {
                document.querySelectorAll('.mood-btn').forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
                document.getElementById('reflectionMood').value = btn.dataset.mood;
            };
        });
        
        // Milestone modal
        const closeMilestone = document.getElementById('closeMilestone');
        const milestoneModal = document.getElementById('milestoneModal');
        if (closeMilestone) {
            closeMilestone.onclick = () => milestoneModal.classList.remove('active');
        }
        if (milestoneModal) {
            milestoneModal.onclick = (e) => {
                if (e.target === milestoneModal) milestoneModal.classList.remove('active');
            };
        }
        
        // Achievement modal
        const closeAchievement = document.getElementById('closeAchievement');
        const achievementModal = document.getElementById('achievementModal');
        if (closeAchievement) {
            closeAchievement.onclick = () => achievementModal.classList.remove('active');
        }
        if (achievementModal) {
            achievementModal.onclick = (e) => {
                if (e.target === achievementModal) achievementModal.classList.remove('active');
            };
        }

        // Category buttons
        document.querySelectorAll('.category-btn').forEach(btn => {
            btn.onclick = () => {
                document.querySelectorAll('.category-btn').forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
            };
        });
        
        // Estimate buttons
        document.querySelectorAll('.estimate-btn').forEach(btn => {
            btn.onclick = () => {
                document.querySelectorAll('.estimate-btn').forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
                document.getElementById('taskEstimate').value = btn.dataset.minutes;
            };
        });
        
        // Keyboard shortcuts
        document.addEventListener('keydown', (e) => {
            // Don't trigger shortcuts when typing in inputs
            if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') {
                if (e.key === 'Escape') {
                    hideModal();
                    hideReflectionModal();
                    document.getElementById('settingsModal')?.classList.remove('active');
                    document.getElementById('milestoneModal')?.classList.remove('active');
                }
                return;
            }
            
            if (e.key === 'Escape') {
                hideModal();
                hideReflectionModal();
                document.getElementById('settingsModal')?.classList.remove('active');
                document.getElementById('milestoneModal')?.classList.remove('active');
                document.getElementById('achievementModal')?.classList.remove('active');
                document.getElementById('pomodoroWidget')?.classList.remove('active');
            } else if (e.key === 'n' || e.key === 'N') {
                e.preventDefault();
                showModal();
            } else if (e.key === 't' || e.key === 'T') {
                e.preventDefault();
                document.getElementById('pomodoroWidget')?.classList.toggle('active');
            } else if (e.key === 'r' || e.key === 'R') {
                e.preventDefault();
                showReflectionModal();
            }
        });
        
        // Schedule type change
        document.querySelectorAll('input[name="schedule"]').forEach(radio => {
            radio.onchange = (e) => {
                document.getElementById('weeklyDays').style.display = 
                    e.target.value === 'weekly' ? 'block' : 'none';
            };
        });
        
        // Task form submit
        document.getElementById('taskForm').onsubmit = (e) => {
            e.preventDefault();
            
            const title = document.getElementById('taskTitle').value;
            const notes = document.getElementById('taskNotes').value;
            const scheduleType = document.querySelector('input[name="schedule"]:checked').value;
            const category = document.querySelector('.category-btn.active')?.dataset.category || 'none';
            const estimate = parseInt(document.getElementById('taskEstimate').value) || 0;
            
            let weeklyDays = [];
            if (scheduleType === 'weekly') {
                weeklyDays = Array.from(document.querySelectorAll('#weeklyDays input:checked'))
                    .map(cb => parseInt(cb.value));
                
                if (weeklyDays.length === 0) {
                    showToast('Please select at least one day', 'error');
                    return;
                }
            }
            
            if (editingTaskId) {
                updateTask(editingTaskId, title, notes, scheduleType, weeklyDays, category, estimate);
            } else {
                addTask(title, notes, scheduleType, weeklyDays, category, estimate);
            }
            
            hideModal();
            render();
        };
        
        // View tabs
        document.querySelectorAll('.tab-btn').forEach(btn => {
            btn.onclick = () => switchView(btn.dataset.view);
        });
        
        // Freeze button
        document.getElementById('useFreezeBtn').onclick = () => {
            if (useFreeze()) {
                render();
            }
        };
        
        // Data export/import
        const exportBtn = document.getElementById('exportData');
        const importInput = document.getElementById('importData');
        const clearBtn = document.getElementById('clearData');
        
        if (exportBtn) exportBtn.onclick = exportData;
        if (importInput) {
            importInput.onchange = (e) => {
                if (e.target.files.length > 0) {
                    importData(e.target.files[0]);
                }
            };
        }
        if (clearBtn) clearBtn.onclick = clearAllData;
    }

    // ===== Initialize =====
    
    function init() {
        // Initialize sounds
        initSounds();
        
        // Apply settings (theme, accent color)
        initSettings();
        
        // Initialize pomodoro timer
        initPomodoro();
        
        // Initialize service worker for PWA (relative path so it works from any base)
        if ('serviceWorker' in navigator) {
            navigator.serviceWorker.register('sw.js').catch(err => {
                console.log('Service worker registration failed:', err);
            });
        }

        checkWeeklyFreezeReset();
        updateGlobalStreak();
        // Silently backfill achievements already earned (e.g. for existing data)
        // so they don't all fire celebrations on first load.
        evaluateAchievements(false);
        initEventHandlers();
        render();
        
        // Check for end of day reflection prompt (after 8 PM)
        const hour = new Date().getHours();
        const todayKey = today();
        const dayState = state.dayStates[todayKey];
        const hasCompletedTasks = dayState && dayState.completedTaskIds && dayState.completedTaskIds.length > 0;
        const hasReflected = reflections[todayKey];
        
        if (hour >= 20 && hasCompletedTasks && !hasReflected) {
            setTimeout(() => {
                const shouldReflect = confirm('Would you like to do your daily reflection?');
                if (shouldReflect) {
                    showReflectionModal();
                }
            }, 1000);
        }
    }

    // Start the app
    init();

})();
