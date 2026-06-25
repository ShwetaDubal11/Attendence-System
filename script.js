// ============ INITIALIZE DATABASE ============
if (!localStorage.getItem('students')) {
    const students = [
        { id: 'S1001', name: 'John Doe', rfid: 'RFID001', password: 'student123', faceRegistered: false },
        { id: 'S1002', name: 'Jane Smith', rfid: 'RFID002', password: 'student456', faceRegistered: false },
        { id: 'S1003', name: 'Mike Johnson', rfid: 'RFID003', password: 'student789', faceRegistered: false }
    ];
    localStorage.setItem('students', JSON.stringify(students));
}

if (!localStorage.getItem('attendance')) {
    localStorage.setItem('attendance', JSON.stringify([]));
}

if (!localStorage.getItem('faceDescriptors')) {
    localStorage.setItem('faceDescriptors', JSON.stringify({}));
}

const ADMIN_CREDENTIALS = { username: 'admin', password: 'admin123' };

// Global variables for face recognition
let faceModelsLoaded = false;
let recognitionStream = null;
let recognitionInterval = null;
let labeledDescriptors = [];

// ============ LOGOUT ============
function logout() {
    localStorage.removeItem('currentUser');
    window.location.href = 'index.html';
}

// ============ LOGIN ============
if (document.getElementById('loginForm')) {
    document.getElementById('loginForm').addEventListener('submit', function(e) {
        e.preventDefault();
        const username = document.getElementById('username').value.trim();
        const password = document.getElementById('password').value.trim();
        const role = document.getElementById('role').value;

        if (role === 'admin' && username === ADMIN_CREDENTIALS.username && password === ADMIN_CREDENTIALS.password) {
            localStorage.setItem('currentUser', JSON.stringify({ id: 'admin', name: 'Admin', role: 'admin' }));
            window.location.href = 'dashboard.html';
        } 
        else if (role === 'student') {
            const students = JSON.parse(localStorage.getItem('students'));
            const student = students.find(s => s.id === username && s.password === password);
            if (student) {
                localStorage.setItem('currentUser', JSON.stringify({ id: student.id, name: student.name, role: 'student' }));
                window.location.href = 'view-attendance.html';
            } else {
                alert('Invalid credentials');
            }
        }
        else { alert('Select role'); }
    });
}

// ============ DASHBOARD ============
if (window.location.pathname.includes('dashboard.html')) {
    const students = JSON.parse(localStorage.getItem('students'));
    const attendance = JSON.parse(localStorage.getItem('attendance'));
    const today = new Date().toISOString().split('T')[0];
    const todayPresent = attendance.filter(a => a.date === today && a.status === 'Present').length;
    const registeredFaces = students.filter(s => s.faceRegistered).length;
    
    document.getElementById('totalStudents').innerText = students.length;
    document.getElementById('todayAttendance').innerText = students.length ? ((todayPresent / students.length) * 100).toFixed(1) + '%' : '0%';
    document.getElementById('registeredFaces').innerText = registeredFaces;
    
    const todayRecords = attendance.filter(a => a.date === today);
    const tbody = document.querySelector('#todayTable tbody');
    if (todayRecords.length === 0) {
        tbody.innerHTML = '<tr><td colspan="5" style="text-align:center;">No attendance today</td></tr>';
    } else {
        tbody.innerHTML = todayRecords.map(a => `<tr><td>${a.time}</td><td>${a.studentId}</td><td>${a.name}</td><td>${a.method}</td><td>✅ Present</td></tr>`).join('');
    }
}

// ============ LOAD FACE MODELS ============
async function loadFaceModels() {
    const statusDiv = document.getElementById('registrationStatus') || document.getElementById('recognitionStatus');
    if (statusDiv) {
        statusDiv.innerHTML = ' Loading AI models... Please wait.';
        statusDiv.style.color = 'blue';
    }
    
    try {
        await faceapi.nets.tinyFaceDetector.loadFromUri('https://raw.githubusercontent.com/justadudewhohacks/face-api.js/master/weights');
        await faceapi.nets.faceLandmark68Net.loadFromUri('https://raw.githubusercontent.com/justadudewhohacks/face-api.js/master/weights');
        await faceapi.nets.faceRecognitionNet.loadFromUri('https://raw.githubusercontent.com/justadudewhohacks/face-api.js/master/weights');
        faceModelsLoaded = true;
        if (statusDiv) {
            statusDiv.innerHTML = ' Models loaded successfully!';
            statusDiv.style.color = 'green';
        }
        loadRegisteredFaces();
        return true;
    } catch (error) {
        console.error('Model load error:', error);
        if (statusDiv) {
            statusDiv.innerHTML = ' Using simplified mode. Face recognition may be limited.';
            statusDiv.style.color = 'orange';
        }
        faceModelsLoaded = false;
        return false;
    }
}

// ============ LOAD REGISTERED FACES FROM DATABASE ============
async function loadRegisteredFaces() {
    const faceData = JSON.parse(localStorage.getItem('faceDescriptors') || '{}');
    labeledDescriptors = [];
    
    for (const [studentId, descriptorData] of Object.entries(faceData)) {
        const students = JSON.parse(localStorage.getItem('students'));
        const student = students.find(s => s.id === studentId);
        if (student && descriptorData) {
            const descriptor = new Float32Array(descriptorData);
            const label = new faceapi.LabeledFaceDescriptors(studentId, [descriptor]);
            labeledDescriptors.push(label);
        }
    }
}

// ============ REGISTER FACE PAGE ============
if (window.location.pathname.includes('register-face.html')) {
    loadFaceModels();
    loadStudentSelect();
    loadFaceList();
}

function loadStudentSelect() {
    const students = JSON.parse(localStorage.getItem('students'));
    const select = document.getElementById('studentSelect');
    select.innerHTML = '<option value="">-- Select Student --</option>' + 
        students.map(s => `<option value="${s.id}" ${s.faceRegistered ? 'disabled' : ''}>${s.id} - ${s.name} ${s.faceRegistered ? '✅ Registered' : ''}</option>`).join('');
}

function loadFaceList() {
    const students = JSON.parse(localStorage.getItem('students'));
    const registered = students.filter(s => s.faceRegistered);
    const list = document.getElementById('faceList');
    list.innerHTML = registered.map(s => `<li> ${s.id} - ${s.name}</li>`).join('');
    if (registered.length === 0) list.innerHTML = '<li>No faces registered yet</li>';
}

let regStream = null;
async function startRegistrationCamera() {
    try {
        regStream = await navigator.mediaDevices.getUserMedia({ video: true });
        const video = document.getElementById('webcam');
        video.srcObject = regStream;
        await video.play();
        document.getElementById('registerBtn').disabled = false;
    } catch (err) {
        alert('Camera access denied');
    }
}

function stopRegistrationCamera() {
    if (regStream) {
        regStream.getTracks().forEach(track => track.stop());
        document.getElementById('registerBtn').disabled = true;
    }
}

async function captureAndRegister() {
    const studentId = document.getElementById('studentSelect').value;
    if (!studentId) {
        alert('Please select a student');
        return;
    }
    
    const video = document.getElementById('webcam');
    const detection = await faceapi.detectSingleFace(video, new faceapi.TinyFaceDetectorOptions())
        .withFaceLandmarks()
        .withFaceDescriptor();
    
    if (!detection) {
        document.getElementById('registrationStatus').innerHTML = ' No face detected! Please look at camera.';
        document.getElementById('registrationStatus').style.color = 'red';
        return;
    }
    
    const descriptor = Array.from(detection.descriptor);
    const faceData = JSON.parse(localStorage.getItem('faceDescriptors') || '{}');
    faceData[studentId] = descriptor;
    localStorage.setItem('faceDescriptors', JSON.stringify(faceData));
    
    const students = JSON.parse(localStorage.getItem('students'));
    const studentIndex = students.findIndex(s => s.id === studentId);
    if (studentIndex !== -1) {
        students[studentIndex].faceRegistered = true;
        localStorage.setItem('students', JSON.stringify(students));
    }
    
    document.getElementById('registrationStatus').innerHTML = ' Face registered successfully!';
    document.getElementById('registrationStatus').style.color = 'green';
    loadStudentSelect();
    loadFaceList();
    loadRegisteredFaces();
    setTimeout(() => stopRegistrationCamera(), 2000);
}

// ============ AUTO ATTENDANCE PAGE ============
if (window.location.pathname.includes('mark-attendance.html')) {
    loadFaceModels();
    loadTodayAttendanceList();
}

let autoRecognitionActive = false;
let markedToday = new Set();

async function startAutoRecognition() {
    if (!faceModelsLoaded) {
        await loadFaceModels();
    }
    
    try {
        recognitionStream = await navigator.mediaDevices.getUserMedia({ video: true });
        const video = document.getElementById('webcam');
        video.srcObject = recognitionStream;
        await video.play();
        
        autoRecognitionActive = true;
        document.getElementById('recognitionStatus').innerHTML = ' Recognition active! Looking for faces...';
        document.getElementById('recognitionStatus').style.color = 'green';
        
        // Get today's marked students
        const today = new Date().toISOString().split('T')[0];
        const attendance = JSON.parse(localStorage.getItem('attendance'));
        markedToday = new Set(attendance.filter(a => a.date === today).map(a => a.studentId));
        
        startFaceRecognitionLoop();
    } catch (err) {
        alert('Camera access denied');
    }
}

async function startFaceRecognitionLoop() {
    const video = document.getElementById('webcam');
    
    recognitionInterval = setInterval(async () => {
        if (!autoRecognitionActive) return;
        
        const detection = await faceapi.detectSingleFace(video, new faceapi.TinyFaceDetectorOptions())
            .withFaceLandmarks()
            .withFaceDescriptor();
        
        if (detection && labeledDescriptors.length > 0) {
            const faceMatcher = new faceapi.FaceMatcher(labeledDescriptors);
            const bestMatch = faceMatcher.findBestMatch(detection.descriptor);
            
            if (bestMatch.label !== 'unknown') {
                const studentId = bestMatch.label;
                const students = JSON.parse(localStorage.getItem('students'));
                const student = students.find(s => s.id === studentId);
                
                if (student && !markedToday.has(studentId)) {
                    markAttendanceAuto(student.id, student.name);
                    markedToday.add(studentId);
                    loadTodayAttendanceList();
                    
                    document.getElementById('recognitionStatus').innerHTML = ` Recognized: ${student.name} - Attendance Marked!`;
                    document.getElementById('recognitionStatus').style.color = 'green';
                    setTimeout(() => {
                        if (autoRecognitionActive) {
                            document.getElementById('recognitionStatus').innerHTML = ' Recognition active! Looking for faces...';
                        }
                    }, 3000);
                } else if (student && markedToday.has(studentId)) {
                    // Already marked, just show recognition
                    document.getElementById('recognitionStatus').innerHTML = ` Recognized: ${student.name} (Already marked today)`;
                }
            } else {
                document.getElementById('recognitionStatus').innerHTML = ' Unknown face detected - Please register first';
            }
        }
    }, 2000);
}

function stopAutoRecognition() {
    autoRecognitionActive = false;
    if (recognitionInterval) clearInterval(recognitionInterval);
    if (recognitionStream) {
        recognitionStream.getTracks().forEach(track => track.stop());
    }
    document.getElementById('recognitionStatus').innerHTML = ' Recognition stopped';
}

function markAttendanceAuto(studentId, studentName) {
    const attendance = JSON.parse(localStorage.getItem('attendance'));
    const today = new Date().toISOString().split('T')[0];
    const now = new Date();
    const time = now.toLocaleTimeString();
    
    attendance.push({
        studentId, name: studentName, date: today, time: time,
        status: 'Present', method: 'Face Recognition (Auto)'
    });
    localStorage.setItem('attendance', JSON.stringify(attendance));
    alert(` Auto attendance marked for ${studentName}`);
}

function loadTodayAttendanceList() {
    const today = new Date().toISOString().split('T')[0];
    const attendance = JSON.parse(localStorage.getItem('attendance'));
    const todayRecords = attendance.filter(a => a.date === today);
    const list = document.getElementById('todayAttendanceList');
    
    if (todayRecords.length === 0) {
        list.innerHTML = '<li>No attendance marked today</li>';
    } else {
        list.innerHTML = todayRecords.map(a => `<li> ${a.name} at ${a.time} (${a.method})</li>`).join('');
    }
}

function markByRFID() {
    const rfid = document.getElementById('rfidInput').value.trim();
    const students = JSON.parse(localStorage.getItem('students'));
    const student = students.find(s => s.rfid === rfid);
    const today = new Date().toISOString().split('T')[0];
    const attendance = JSON.parse(localStorage.getItem('attendance'));
    const alreadyMarked = attendance.find(a => a.studentId === student?.id && a.date === today);
    
    if (student && !alreadyMarked) {
        markAttendanceAuto(student.id, student.name);
        document.getElementById('rfidResult').innerHTML = ` ${student.name} marked via RFID`;
        document.getElementById('rfidResult').style.color = 'green';
        document.getElementById('rfidInput').value = '';
        loadTodayAttendanceList();
    } else if (alreadyMarked) {
        document.getElementById('rfidResult').innerHTML = ` ${student.name} already marked today`;
        document.getElementById('rfidResult').style.color = 'orange';
    } else {
        document.getElementById('rfidResult').innerHTML = ' Invalid RFID';
        document.getElementById('rfidResult').style.color = 'red';
    }
    setTimeout(() => document.getElementById('rfidResult').innerHTML = '', 3000);
}

// ============ VIEW ATTENDANCE ============
if (window.location.pathname.includes('view-attendance.html')) {
    loadAttendanceTable();
}

function loadAttendanceTable(dateFilter = '') {
    let attendance = JSON.parse(localStorage.getItem('attendance'));
    if (dateFilter) attendance = attendance.filter(a => a.date === dateFilter);
    attendance.sort((a, b) => new Date(b.date) - new Date(a.date));
    
    const tbody = document.querySelector('#attendanceTable tbody');
    if (attendance.length === 0) {
        tbody.innerHTML = '<tr><td colspan="6" style="text-align:center;">No records found</td></tr>';
    } else {
        tbody.innerHTML = attendance.map(a => `<tr>
            <td>${a.studentId}</td><td>${a.name}</td><td>${a.date}</td>
            <td>${a.time}</td><td>${a.method}</td><td style="color:green;"> Present</td>
        </td>`).join('');
    }
}

function filterAttendance() { loadAttendanceTable(document.getElementById('dateFilter').value); }

function exportToCSV() {
    const attendance = JSON.parse(localStorage.getItem('attendance'));
    let csv = 'Student ID,Name,Date,Time,Method,Status\n';
    attendance.forEach(a => csv += `${a.studentId},${a.name},${a.date},${a.time},${a.method},Present\n`);
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `attendance_${new Date().toISOString().split('T')[0]}.csv`;
    a.click();
    URL.revokeObjectURL(url);
}

// ============ MANAGE STUDENTS ============
if (window.location.pathname.includes('manage-students.html')) { loadStudentTable(); }

function loadStudentTable() {
    const students = JSON.parse(localStorage.getItem('students'));
    const tbody = document.querySelector('#studentTable tbody');
    tbody.innerHTML = students.map(s => `<tr>
        <td>${s.id}</td><td>${s.name}</td><td>${s.rfid}</td>
        <td>${s.faceRegistered ? ' Yes' : ' No'}</td>
        <td><button onclick="deleteStudent('${s.id}')" class="btn-danger">Delete</button></td>
    </tr>`).join('');
}

function addStudent() {
    const id = document.getElementById('studentId').value.trim();
    const name = document.getElementById('studentName').value.trim();
    const rfid = document.getElementById('rfidCard').value.trim();
    const password = document.getElementById('studentPassword').value.trim() || 'student123';
    
    if (id && name && rfid) {
        const students = JSON.parse(localStorage.getItem('students'));
        if (students.find(s => s.id === id)) return alert('ID exists');
        if (students.find(s => s.rfid === rfid)) return alert('RFID exists');
        
        students.push({ id, name, rfid, password, faceRegistered: false });
        localStorage.setItem('students', JSON.stringify(students));
        loadStudentTable();
        document.getElementById('studentId').value = '';
        document.getElementById('studentName').value = '';
        document.getElementById('rfidCard').value = '';
        document.getElementById('studentPassword').value = '';
        alert(` Student added! Login: ${id} / ${password}`);
    } else { alert('Fill all fields'); }
}

function deleteStudent(id) {
    if (confirm('Delete student?')) {
        let students = JSON.parse(localStorage.getItem('students'));
        students = students.filter(s => s.id !== id);
        localStorage.setItem('students', JSON.stringify(students));
        const faceData = JSON.parse(localStorage.getItem('faceDescriptors'));
        delete faceData[id];
        localStorage.setItem('faceDescriptors', JSON.stringify(faceData));
        loadStudentTable();
    }
}

// ============ PROTECT PAGES ============
const protectedPages = ['dashboard.html', 'register-face.html', 'mark-attendance.html', 'view-attendance.html', 'manage-students.html'];
const currentPage = window.location.pathname.split('/').pop();
if (protectedPages.includes(currentPage)) {
    const currentUser = JSON.parse(localStorage.getItem('currentUser'));
    if (!currentUser) window.location.href = 'index.html';
    if (currentUser?.role === 'student' && currentPage !== 'view-attendance.html') {
        alert('Students can only view attendance');
        window.location.href = 'view-attendance.html';
    }
}