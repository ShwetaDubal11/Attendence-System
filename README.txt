SMART ATTENDANCE SYSTEM - SETUP GUIDE

1. Save all files in one folder.
2. Open index.html in any modern browser (Chrome/Firefox/Edge).
3. Login with:
   Admin: admin / admin123
   Student: S1001 / student123

FEATURES:
 Face Recognition (simulated with prompt)
 RFID Card scanning
 Mark attendance manually
 View attendance with date filter
 Add/edit/delete students
 Data stored in browser (localStorage)

For real Face Recognition API integration, replace simulateFaceRecognition()
with actual WebRTC + Face-api.js or Azure Face API.

RFID simulation: Use card numbers RFID001, RFID002