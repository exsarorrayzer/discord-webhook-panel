let spamInterval = null;

function switchTab(tabId) {
    document.querySelectorAll('.panel').forEach(p => p.classList.remove('active'));
    document.querySelectorAll('.nav-btn').forEach(b => b.classList.remove('active'));
    
    document.getElementById(`tab-${tabId}`).classList.add('active');
    event.currentTarget.classList.add('active');
}

function getUrl() {
    const url = document.getElementById('webhookUrl').value;
    if (!url) {
        alert("Lütfen Webhook URL girin!");
        return null;
    }
    return url;
}

async function sendMessage() {
    const url = getUrl();
    if (!url) return;

    const content = document.getElementById('msgContent').value;
    const username = document.getElementById('msgUsername').value;
    const avatar_url = document.getElementById('msgAvatar').value;

    if (!content) return alert("Mesaj boş olamaz");

    await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content, username, avatar_url })
    });
    alert("Mesaj Gönderildi");
}

async function sendEmbed() {
    const url = getUrl();
    if (!url) return;

    const embed = {
        title: document.getElementById('embTitle').value,
        description: document.getElementById('embDesc').value,
        color: parseInt(document.getElementById('embColor').value.replace("#", ""), 16),
        footer: { text: document.getElementById('embFooter').value },
        image: { url: document.getElementById('embImage').value },
        thumbnail: { url: document.getElementById('embThumb').value }
    };

    const username = document.getElementById('embUsername').value;

    await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, embeds: [embed] })
    });
    alert("Embed Gönderildi");
}

async function sendFile() {
    const url = getUrl();
    if (!url) return;

    const fileInput = document.getElementById('fileInput');
    if (fileInput.files.length === 0) return alert("Dosya seçilmedi");

    const formData = new FormData();
    formData.append("file", fileInput.files[0]);

    await fetch(url, {
        method: 'POST',
        body: formData
    });
    alert("Dosya Gönderildi");
}

async function startSpam() {
    const url = getUrl();
    if (!url) return;

    const content = document.getElementById('spamContent').value;
    const count = parseInt(document.getElementById('spamCount').value);
    const status = document.getElementById('spamStatus');
    
    if (!content) return alert("Spam mesajı girin");
    
    let sent = 0;
    status.innerText = "Spam Başladı...";

    spamInterval = setInterval(async () => {
        if (sent >= count) {
            stopSpam();
            return;
        }
        
        try {
            await fetch(url, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ content })
            });
            sent++;
            status.innerText = `Gönderildi: ${sent}/${count}`;
        } catch (e) {
            console.error(e);
        }
    }, 250); 
}

function stopSpam() {
    if (spamInterval) {
        clearInterval(spamInterval);
        spamInterval = null;
        document.getElementById('spamStatus').innerText = "Spam Durduruldu veya Bitti.";
    }
}

async function deleteWebhook() {
    const url = getUrl();
    if (!url) return;

    if (confirm("EMİN MİSİN? Webhook kalıcı olarak silinecek!")) {
        try {
            const res = await fetch(url, { method: 'DELETE' });
            if (res.ok) {
                alert("Webhook başarıyla silindi!");
                document.getElementById('webhookUrl').value = "";
            } else {
                alert("Hata oluştu, webhook silinemedi.");
            }
        } catch (e) {
            alert("İşlem başarısız.");
        }
    }
}
