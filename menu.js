document.addEventListener("DOMContentLoaded", () => {
    const hamburger = document.getElementById("hamburger");
    const menu = document.getElementById("menu");

    // Create overlay element
    const overlay = document.createElement("div");
    overlay.className = "menu-overlay";
    overlay.id = "menuOverlay";
    document.body.appendChild(overlay);

    function openMenu() {
        hamburger.classList.add("active");
        menu.classList.add("show");
        overlay.classList.add("show");
        document.body.style.overflow = "hidden";
    }

    function closeMenu() {
        hamburger.classList.remove("active");
        menu.classList.remove("show");
        overlay.classList.remove("show");
        document.body.style.overflow = "";
    }

    if (hamburger && menu) {
        hamburger.addEventListener("click", () => {
            if (menu.classList.contains("show")) {
                closeMenu();
            } else {
                openMenu();
            }
        });

        // Close when clicking overlay
        overlay.addEventListener("click", closeMenu);

        // Close when clicking a menu link
        menu.querySelectorAll("a").forEach(link => {
            link.addEventListener("click", closeMenu);
        });

        // Close on Escape key
        document.addEventListener("keydown", (e) => {
            if (e.key === "Escape" && menu.classList.contains("show")) {
                closeMenu();
            }
        });
    }
});

