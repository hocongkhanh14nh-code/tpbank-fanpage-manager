// Disable the obsolete sign-in page even if a browser still has its old HTML.
document.getElementById("signin")?.remove();
document.getElementById("work")?.remove();
const notice = document.getElementById("notice");
if (notice) notice.textContent = "Luồng xác minh và phân giao RBO đã ngừng.";
