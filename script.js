let spamInterval = null;
let savedWebhooks = JSON.parse(localStorage.getItem('wh_list') || '[]');

window.onload = () => { renderSavedList(); updatePreview(); };

function switchTab(tabId) {
    document.querySelectorAll('.panel').forEach(p => p.classList.remove('active'));
    document.querySelectorAll('.nav-btn').forEach(b => b.classList.remove('active'));
    document.getElementById(`tab-${tabId}`).classList.add('active');
    if(event) event.currentTarget.classList.add('active');
}

async function lookupWebhook() {
    const url = document.getElementById('webhookUrl').value;
    const infoDiv = document.getElementById('infoDisplay');
    if(!url.includes("discord.com/api/webhooks")) return;
    try {
        const res = await fetch(url);
        const data = await res.json();
        infoDiv.innerHTML = `<div class="wh-info-box"><img src="https://cdn.discordapp.com/avatars/${data.id}/${data.avatar}.png" onerror="this.src='https://discord.com/assets/1f0ac51f41b51247.png'"><div><p><strong>İsim:</strong> ${data.name}</p><p><strong>Kanal ID:</strong> ${data.channel_id}</p><p><strong>Sunucu ID:</strong> ${data.guild_id}</p></div></div>`;
    } catch(e) { infoDiv.innerText = "Webhook geçersiz."; }
}

function updatePreview() {
    document.getElementById('preName').innerText = document.getElementById('msgUsername').value || "Webhook Bot";
    document.getElementById('preText').innerText = document.getElementById('msgContent').value || "Mesaj içeriği...";
    document.getElementById('preAvatar').src = document.getElementById('msgAvatar').value || "https://discord.com/assets/1f0ac51f41b51247.png";
    const embTitle = document.getElementById('embTitle').value;
    const embDesc = document.getElementById('embDesc').value;
    const preEmb = document.getElementById('preEmbed');
    if(embTitle || embDesc) {
        preEmb.style.display = "block";
        preEmb.style.borderLeftColor = document.getElementById('embColor').value;
        document.getElementById('preEmbedTitle').innerText = embTitle;
        document.getElementById('preEmbedDesc').innerText = embDesc;
    } else { preEmb.style.display = "none"; }
}

async function sendMessage() {
    const url = document.getElementById('webhookUrl').value;
    const payload = {
        username: document.getElementById('msgUsername').value,
        avatar_url: document.getElementById('msgAvatar').value,
        content: document.getElementById('msgContent').value,
        embeds: document.getElementById('embTitle').value ? [{
            title: document.getElementById('embTitle').value,
            description: document.getElementById('embDesc').value,
            color: parseInt(document.getElementById('embColor').value.replace("#",""), 16)
        }] : []
    };
    await fetch(url, { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify(payload)});
    alert("Gönderildi!");
}

async function sendFile() {
    const url = document.getElementById('webhookUrl').value;
    const file = document.getElementById('fileInput').files[0];
    if(!file) return alert("Dosya seçin");
    const formData = new FormData();
    formData.append("file", file);
    await fetch(url, { method: 'POST', body: formData });
    alert("Dosya gönderildi!");
}

async function startSpam() {
    const url = document.getElementById('webhookUrl').value;
    const content = document.getElementById('spamContent').value;
    const count = parseInt(document.getElementById('spamCount').value);
    let delay = parseInt(document.getElementById('spamDelay').value) * 1000;
    if(delay > 25200000) delay = 25200000;
    let sent = 0;
    spamInterval = setInterval(async () => {
        if(sent >= count) return stopSpam();
        await fetch(url, { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify({content})});
        sent++;
        document.getElementById('spamProgress').innerText = `Durum: ${sent}/${count}`;
    }, delay);
}

function stopSpam() { clearInterval(spamInterval); document.getElementById('spamProgress').innerText = "Durduruldu."; }

async function updateWebhookProfile() {
    const url = document.getElementById('webhookUrl').value;
    const name = document.getElementById('setWeightName').value;
    await fetch(url, { method: 'PATCH', headers: {'Content-Type':'application/json'}, body: JSON.stringify({ name })});
    alert("Profil güncellendi!");
}

async function deleteWebhook() {
    const url = document.getElementById('webhookUrl').value;
    if(confirm("SİLSİN Mİ?")) {
        await fetch(url, { method: 'DELETE' });
        alert("Silindi!");
        document.getElementById('webhookUrl').value = "";
    }
}

function saveCurrentWebhook() {
    const url = document.getElementById('webhookUrl').value;
    if(url && !savedWebhooks.includes(url)) {
        savedWebhooks.push(url);
        localStorage.setItem('wh_list', JSON.stringify(savedWebhooks));
        renderSavedList();
    }
}

function renderSavedList() {
    const list = document.getElementById('webhookList');
    list.innerHTML = savedWebhooks.map((url, i) => `<li><span onclick="loadWh('${url}')">WH #${i+1}</span> <i class="fa-solid fa-xmark" onclick="removeWh(${i})"></i></li>`).join('');
}

function loadWh(url) { document.getElementById('webhookUrl').value = url; lookupWebhook(); }
function removeWh(i) { savedWebhooks.splice(i, 1); localStorage.setItem('wh_list', JSON.stringify(savedWebhooks)); renderSavedList(); }
