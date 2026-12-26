const CONTACT_ENDPOINT = "https://api.jelma.be/contact";
const REQUEST_TIMEOUT_MS = 12000;
const DEFAULT_TOPIC = "Algemene vraag";

function initContactForm() {
    const form = document.querySelector("#contact-form");
    if (!form) return;

    const message = document.querySelector("#form-message");
    const submitButton = form.querySelector("button[type='submit']");
    const topicRadios = Array.from(form.querySelectorAll("input[type='radio'][name='topic']"));
    const emailInput = form.querySelector("#email");
    const phoneInput = form.querySelector("#phone");

    if (!message || !submitButton) return;

    form.noValidate = true;

    function selectTopic(topicValue) {
        if (!topicValue || !topicRadios.length) return;
        const target = topicRadios.find((radio) => radio.value === topicValue);
        if (target) {
            target.checked = true;
        }
    }

    const initialTopic = new URLSearchParams(window.location.search).get("topic");
    if (initialTopic) {
        selectTopic(initialTopic);
    }

    document.querySelectorAll("[data-contact-topic]").forEach((trigger) => {
        trigger.addEventListener("click", () => {
            selectTopic(trigger.dataset.contactTopic);
        });
    });

    function clearMessage() {
        message.className = "form-message";
        message.textContent = "";
    }

    function setContactDescribedBy(includeError) {
        const value = includeError ? "contact-requirement form-message" : "contact-requirement";
        [emailInput, phoneInput].forEach((input) => {
            if (input) input.setAttribute("aria-describedby", value);
        });
    }

    function clearInvalidStates() {
        form.querySelectorAll("[aria-invalid='true']").forEach((el) => {
            el.removeAttribute("aria-invalid");
        });
        setContactDescribedBy(false);
    }

    function isValidEmail(email) {
        return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
    }

    function syncSharedContactValidity() {
        const emailVal = emailInput ? emailInput.value.trim() : "";
        const phoneVal = phoneInput ? phoneInput.value.trim() : "";
        const emailInvalid = emailInput && emailInput.getAttribute("aria-invalid") === "true";
        const phoneInvalid = phoneInput && phoneInput.getAttribute("aria-invalid") === "true";

        if (!emailInvalid && !phoneInvalid) return;

        if (phoneVal && (!emailVal || isValidEmail(emailVal))) {
            clearInvalidStates();
        } else if (emailVal && isValidEmail(emailVal)) {
            clearInvalidStates();
        }
    }

    form.addEventListener("input", () => {
        syncSharedContactValidity();
        if (message.classList.contains("error")) {
            clearMessage();
        }
    });

    form.addEventListener("change", () => {
        if (message.classList.contains("error")) {
            clearMessage();
        }
    });

    function showMessage(type, text) {
        message.className = `form-message ${type}`;
        message.textContent = text;
    }

    function getRawData() {
        const formData = new FormData(form);
        return {
            topic: String(formData.get("topic") || "").trim(),
            name: String(formData.get("name") || "").trim(),
            email: String(formData.get("email") || "").trim(),
            phone: String(formData.get("phone") || "").trim(),
            message: String(formData.get("message") || "").trim()
        };
    }

    function buildApiPayload(raw) {
        const messageText = raw.topic && raw.topic !== DEFAULT_TOPIC
            ? `[Onderwerp: ${raw.topic}]${raw.message ? "\n\n" + raw.message : ""}`
            : raw.message;

        return {
            name: raw.name,
            email: raw.email,
            phone: raw.phone,
            message: messageText,
            source: "jelma.be"
        };
    }

    function buildMailtoFallback(raw) {
        const lines = [];
        if (raw.topic) lines.push("Onderwerp: " + raw.topic);
        if (raw.name) lines.push("Naam: " + raw.name);
        if (raw.email) lines.push("E-mail: " + raw.email);
        if (raw.phone) lines.push("Telefoon: " + raw.phone);
        if (raw.message) lines.push("\nBericht:\n" + raw.message);
        const subjectLabel = raw.topic
            ? `Contactformulier jelma.be — ${raw.topic}`
            : "Contactformulier jelma.be";
        const subject = encodeURIComponent(subjectLabel);
        const body = encodeURIComponent(lines.join("\n"));
        return "mailto:contactform@jelma.be?subject=" + subject + "&body=" + body;
    }

    function showFallbackMessage(raw) {
        message.className = "form-message error";
        message.textContent = "Door een technisch probleem kon het bericht niet verstuurd worden. ";
        const link = document.createElement("a");
        link.href = buildMailtoFallback(raw);
        link.textContent = "Stuur ons een e-mail.";
        message.appendChild(link);
    }

    form.addEventListener("submit", async (event) => {
        event.preventDefault();
        clearInvalidStates();

        const raw = getRawData();
        if (!raw.email && !raw.phone) {
            if (emailInput) emailInput.setAttribute("aria-invalid", "true");
            if (phoneInput) phoneInput.setAttribute("aria-invalid", "true");
            setContactDescribedBy(true);
            showMessage("error", "Vul een e-mailadres of telefoonnummer in.");
            if (emailInput) emailInput.focus();
            return;
        }

        if (raw.email && !isValidEmail(raw.email)) {
            if (emailInput) emailInput.setAttribute("aria-invalid", "true");
            setContactDescribedBy(true);
            showMessage("error", "Vul een geldig e-mailadres in.");
            if (emailInput) emailInput.focus();
            return;
        }

        const payload = buildApiPayload(raw);

        submitButton.disabled = true;
        submitButton.textContent = "Bezig met versturen...";
        clearMessage();

        const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
        const timeoutId = controller
            ? setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)
            : null;

        try {
            const response = await fetch(CONTACT_ENDPOINT, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify(payload),
                signal: controller ? controller.signal : undefined
            });

            let responseBody = null;
            try {
                responseBody = await response.json();
            } catch {
                responseBody = null;
            }

            if ((response.status === 200 || response.status === 201) && (!responseBody || responseBody.ok !== false)) {
                form.reset();
                selectTopic(DEFAULT_TOPIC);
                showMessage("success", "Bedankt voor je bericht. We nemen zo snel mogelijk contact op.");
            } else if (response.status === 400) {
                showMessage("error", "Controleer je gegevens en probeer opnieuw.");
            } else {
                showFallbackMessage(raw);
            }
        } catch {
            showFallbackMessage(raw);
        } finally {
            if (timeoutId !== null) clearTimeout(timeoutId);
            submitButton.disabled = false;
            submitButton.textContent = "Verstuur bericht";
        }
    });
}

if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initContactForm);
} else {
    initContactForm();
}
