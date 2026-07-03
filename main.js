class GameApp {
    constructor() {
        this.MAIN_PICK = 30; // 每局从 50 个主节点中随机抽取的数量（M01 固定为第 1 步）
        this.mainSequence = this.pickMainSequence();
        this.mainIndex = 0;
        this.currentNodeId = this.mainSequence[0];
        this.scores = { C: 0, F: 0, R: 0, S: 0, A: 0, P: 0, I: 0, M: 0 };
        this.maxSteps = this.mainSequence.length;
        this.actualSteps = 1;
        
        // Elements
        this.stepLabelEl = document.getElementById('step-label');
        this.dotsContainer = document.getElementById('dots-container');
        this.yearEl = document.getElementById('year');
        this.titleEl = document.getElementById('title');
        this.setupTextEl = document.getElementById('setup-text');
        this.optionsContainer = document.getElementById('options-container');
        
        this.endingScreen = document.getElementById('ending-screen');
        this.endingTitleEl = document.getElementById('ending-title');
        this.endingDescEl = document.getElementById('ending-desc');
        
        this.pTitleEl = document.getElementById('personality-title');
        this.pTagsEl = document.getElementById('personality-tags');
        this.pDescEl = document.getElementById('personality-desc');
        
        this.statStepsEl = document.getElementById('stat-steps');
        this.statEndingNameEl = document.getElementById('stat-ending-name');
        this.statRarityEl = document.getElementById('stat-rarity');
        
        this.restartBtn = document.getElementById('restart-btn');
        this.saveBtn = document.getElementById('save-btn');
        this.endingCollectionProgressEl = document.getElementById('ending-collection-progress');
        this.fadeElements = document.querySelectorAll('.fade-element');
        
        document.getElementById('rewind-btn').addEventListener('click', () => {
            this.rewindToLastBranch();
        });

        this.restartBtn.addEventListener('click', () => this.restartGame());
        
        if (this.saveBtn) {
            this.saveBtn.addEventListener('click', () => this.saveScreenshot());
        }
        
        // Dynamically generate QR Code pointing to the current URL
        // 用同步方式生成 QR：先在 canvas 上画，再立即转成 data URL 写入 <img>，
        // 这样 html2canvas 截图时永远只看到一个完整的 <img>，不会因为 canvas 异步
        // 转 img 的时序问题导致二维码区域空白。
        this.generateQRCode();
        
        this.updateCollectionUI();
        
        this.history = [];
        this.lastDominantTraits = [];
        this.comboCount = 0;
        
        this.init();
    }

    generateQRCode() {
        const qrContainer = document.querySelector('.qr-code');
        if (!qrContainer) return;
        if (typeof QRCode === 'undefined') { console.warn('QRCode library not loaded'); return; }
        try {
            qrContainer.innerHTML = '';
            const tmp = document.createElement('div');
            tmp.style.cssText = 'position:absolute;left:-9999px;top:-9999px;width:240px;height:240px;';
            document.body.appendChild(tmp);
            const qr = new QRCode(tmp, {
                text: window.location.href.split('?')[0].split('#')[0],
                width: 240, height: 240,
                colorDark: "#000000", colorLight: "#ffffff",
                correctLevel: QRCode.CorrectLevel.M
            });
            const canvas = tmp.querySelector('canvas');
            const oldImg = tmp.querySelector('img');
            let dataUrl = '';
            if (canvas) { try { dataUrl = canvas.toDataURL('image/png'); } catch (e) { dataUrl = ''; } }
            else if (oldImg && oldImg.src) { dataUrl = oldImg.src; }
            if (qr && typeof qr.clear === 'function') { try { qr.clear(); } catch (e) {} }
            tmp.remove();
            qrContainer.innerHTML = '';
            if (dataUrl) {
                const img = document.createElement('img');
                img.src = dataUrl; img.width = 240; img.height = 240;
                img.style.cssText = 'display:block;width:100%;height:100%;border:0;';
                qrContainer.appendChild(img);
            } else {
                qrContainer.innerHTML = '<div style="width:100%;height:100%;background:#fff;"></div>';
            }
        } catch (e) { console.error('QR code generation failed:', e); }
    }

    init() {
        this.renderNode(this.currentNodeId);
    }

    /**
     * 抽取主节点序列：第 1 步固定 M01 鸿门宴，其余从 M02..N17 随机抽取，按 chrono 升序。
     */
    pickMainSequence() {
        const others = Object.values(window.storyNodes).filter(n => n.isMain && n.id !== 'M01');
        const arr = others.slice();
        for (let i = arr.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [arr[i], arr[j]] = [arr[j], arr[i]];
        }
        const k = Math.min(this.MAIN_PICK - 1, arr.length);
        const picked = arr.slice(0, k);
        picked.sort((a, b) => a.chrono - b.chrono);
        return ['M01'].concat(picked.map(n => n.id));
    }

    /**
     * 子线出口路由：以单一维度区分三条出口 A/B/C，保证混合玩法下分布均衡。
     */
    resolveHubExit(hubKey) {
        const s = this.scores;
        const profiles = {
            chu:   { A: s.R, B: s.S, C: s.F },
            // 三国出口三分：A 门阀/知识、B 信仰/分裂、C 枭雄/神权，三路大致均衡
            san:   { A: s.F, B: s.M + s.P, C: s.A + s.C },
            jiang: { A: s.S, B: s.C, C: s.F },
            xin:   { A: s.I, B: s.M, C: s.F },
            yuan:  { A: s.C, B: s.F, C: s.A },
            men:   { A: s.F, B: s.S, C: s.R },
        };
        const p = profiles[hubKey];
        if (!p) { console.error('Unknown hub:', hubKey); return null; }
        const entries = [['A', p.A], ['B', p.B], ['C', p.C]];
        entries.sort((x, y) => y[1] - x[1]);
        return `HUB_${hubKey}_${entries[0][0]}_1`;
    }

    updateCollectionUI() {
        try {
            const collected = JSON.parse(localStorage.getItem('collectedEndings') || '[]');
            // 仅在结果页 / 海报显示收集进度，并列出已解锁的大结局名称
            if (this.endingCollectionProgressEl) {
                let html = `<div class="collection-line">大结局图鉴收集进度：${collected.length} / 30</div>`;
                if (collected.length > 0) {
                    const titles = collected
                        .map(id => (window.endings[id] ? window.endings[id].title : id))
                        .join('、');
                    html += `<div class="collection-unlocked">已解锁：${titles}</div>`;
                }
                this.endingCollectionProgressEl.innerHTML = html;
            }
        } catch(e) {
            console.error("Local storage error", e);
        }
    }
    
    saveEnding(endingId) {
        let collected = JSON.parse(localStorage.getItem('collectedEndings') || '[]');
        if (!collected.includes(endingId)) {
            collected.push(endingId);
            localStorage.setItem('collectedEndings', JSON.stringify(collected));
            this.updateCollectionUI();
        }
    }
    
    rewindToLastBranch() {
        if (!this.history || this.history.length === 0) return;
        
        let targetState = null;
        for (let i = this.history.length - 1; i >= 0; i--) {
            const state = this.history[i];
            const node = window.storyNodes[state.currentNodeId];
            if (node && node.isMain) {
                targetState = state;
                this.history = this.history.slice(0, i);
                break;
            }
        }
        
        if (!targetState) {
            targetState = this.history[0];
            this.history = [];
        }

        this.scores = targetState.scores;
        this.currentNodeId = targetState.currentNodeId;
        this.actualSteps = targetState.actualSteps;
        this.mainIndex = targetState.mainIndex;
        
        document.getElementById('ending-screen').classList.add('hidden');
        this.renderNode(this.currentNodeId);
    }
    
    async renderNode(nodeId) {
        this.fadeElements.forEach(el => el.classList.remove('visible'));
        await new Promise(r => setTimeout(r, 400));
        
        const node = window.storyNodes[nodeId];
        if (!node) {
            console.error('Node not found:', nodeId);
            return;
        }
        
        // Render Progress Bar —— 主节点按所在抽签序列的位置标号；支线节点显示累计步数
        let stepNum;
        if (node.isMain) {
            const idx = this.mainSequence.indexOf(node.id);
            stepNum = idx >= 0 ? idx + 1 : this.actualSteps;
        } else {
            stepNum = this.actualSteps;
        }
        this.stepLabelEl.textContent = `第 ${stepNum} 步 · ${node.title.split(' ')[0]}`;

        this.dotsContainer.innerHTML = '';
        for (let i = 1; i <= this.maxSteps; i++) {
            const dot = document.createElement('div');
            dot.className = 'dot';
            if (i < stepNum) dot.classList.add('passed');
            else if (i === stepNum) dot.classList.add('active');
            this.dotsContainer.appendChild(dot);
        }
        
        this.yearEl.textContent = node.year || "";
        this.titleEl.textContent = node.title || "";
        
        let setupHtml = node.setup;
        const keyNames = ['项羽', '刘邦', '范增', '韩信', '张良', '萧何', '陈平', '吕雉', '英布', '彭越', '章邯', '司马欣', '董翳', '义帝', '楚怀王'];
        keyNames.forEach(name => {
            const regex = new RegExp(name, 'g');
            setupHtml = setupHtml.replace(regex, `<strong class="highlight-name">${name}</strong>`);
        });
        this.setupTextEl.innerHTML = setupHtml;

        
        this.optionsContainer.innerHTML = '';
        // 随机打乱选项显示顺序（史实选项不再固定在第一个）。
        // 逻辑安全：点击绑定的是选项对象本身，styling 取决于 opt.isHistorical，与顺序无关。
        const displayOptions = node.options.slice();
        for (let i = displayOptions.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [displayOptions[i], displayOptions[j]] = [displayOptions[j], displayOptions[i]];
        }
        displayOptions.forEach(opt => {
            const btn = document.createElement('div');
            btn.className = 'option-btn ' + (opt.isHistorical ? 'option-historical' : 'option-alt');
            
            const subtextHtml = opt.subtext ? `<div class="option-subtext">${opt.subtext}</div>` : '';
            
            btn.innerHTML = `
                <div class="option-main" style="width: calc(100% - 20px); text-align: left;">
                    <div class="option-header" style="justify-content: flex-start;">
                        <span class="option-title">${opt.text}</span>
                    </div>
                    ${subtextHtml}
                </div>
                <span class="option-arrow">→</span>
            `;
            btn.addEventListener('click', () => this.handleOptionClick(opt));
            this.optionsContainer.appendChild(btn);
        });
        
        setTimeout(() => {
            this.fadeElements.forEach(el => el.classList.add('visible'));
        }, 50);
    }
    
    handleOptionClick(option) {
        // 记录时空快照
        this.history.push({
            currentNodeId: this.currentNodeId,
            scores: { ...this.scores },
            actualSteps: this.actualSteps,
            mainIndex: this.mainIndex
        });

        this.actualSteps++;

        // 结算分数
        if (option.scores) {
            for (let k in option.scores) {
                this.scores[k] += option.scores[k];
            }
        }

        let nextId = option.next;

        // 史实选项 + 当前是主节点 → 从随机序列中查找下一个主节点
        const currentNode = window.storyNodes[this.currentNodeId];
        if (currentNode && currentNode.isMain && option.isHistorical) {
            this.mainIndex++;
            if (this.mainIndex >= this.mainSequence.length) {
                // 走完整条主线 → 炎汉正统
                this.showEnding('E01');
                return;
            }
            nextId = this.mainSequence[this.mainIndex];
        }

        // 枢纽出口哨兵 __HUB_XXX_EXIT__ → 根据评分路由到具体子线出口
        const hubExitMatch = nextId && /^__HUB_([a-z]+)_EXIT__$/.exec(nextId);
        if (hubExitMatch) {
            const hubKey = hubExitMatch[1];
            nextId = this.resolveHubExit(hubKey);
            if (!nextId) {
                console.error("Hub exit unresolved for", hubKey);
                return;
            }
        }

        
        
        // 历史惯性修正：强制存活最少 7 步（避免过短的局）
        if (nextId && nextId.startsWith('E') && this.actualSteps < 7) {
            this.mainIndex++;
            if (this.mainIndex >= this.mainSequence.length) {
                nextId = 'E01'; // 走完全程
            } else {
                nextId = this.mainSequence[this.mainIndex]; // 强制拉回下一段史实主线
            }
        }

        if (!nextId || nextId === '__NEXT_MAIN__') {
            console.error("No next node!", option);
            return;
        }

        this.currentNodeId = nextId;
        if (nextId.startsWith('E')) {
            this.showEnding(nextId);
        } else {
            this.renderNode(nextId);
        }
    }
    
    calculatePersonality() {
        const s = this.scores;
        const traits = [
            s.C >= s.F ? 'C' : 'F',
            s.R >= s.S ? 'R' : 'S',
            s.A >= s.P ? 'A' : 'P',
            s.I >= s.M ? 'I' : 'M'
        ];
        
        let bestMatch = window.personalities[0];
        let maxOverlap = -1;
        
        window.personalities.forEach(p => {
            let overlap = p.tags.filter(t => traits.includes(t)).length;
            if (overlap > maxOverlap) {
                maxOverlap = overlap;
                bestMatch = p;
            }
        });
        
        return { traits, bestMatch };
    }
    
        showEnding(endingId) {
        const ending = window.endings[endingId];
        if (!ending) return;

        this.saveEnding(endingId);
        // 确保结果页/海报上的收集进度始终为最新（即使是重复结局）
        this.updateCollectionUI();
        
        // 1. 基本文本更新
        const titleEl = document.getElementById('ending-title');
        const descEl = document.getElementById('ending-desc');
        const quoteEl = document.getElementById('brutal-quote');
        
        if (titleEl) titleEl.textContent = ending.title;
        if (descEl) descEl.textContent = ending.desc;
        if (quoteEl) quoteEl.textContent = ending.quote || "既然天命已定，何须多言！";
        
        // 2. 个性计算与印章
        const { bestMatch } = this.calculatePersonality();
        const stampLabelEl = document.getElementById('stamp-label');
        if (stampLabelEl) {
            stampLabelEl.textContent = bestMatch.label || bestMatch.name;
        }
        
        // 3. 计算 4 项对抗维度比例
        const s = this.scores;
        const calcRatio = (a, b) => {
            const sum = a + b;
            if (sum === 0) return 50;
            return Math.round((a / sum) * 100);
        };
        
        const cfRatio = calcRatio(s.C, s.F);
        const rsRatio = calcRatio(s.R, s.S);
        const apRatio = calcRatio(s.A, s.P);
        const imRatio = calcRatio(s.I, s.M);
        
        const barCf = document.getElementById('bar-cf');
        const barRs = document.getElementById('bar-rs');
        const barAp = document.getElementById('bar-ap');
        const barIm = document.getElementById('bar-im');
        
        // 初始化宽度为0
        if (barCf) { barCf.style.width = '0%'; barCf.textContent = ''; }
        if (barRs) { barRs.style.width = '0%'; barRs.textContent = ''; }
        if (barAp) { barAp.style.width = '0%'; barAp.textContent = ''; }
        if (barIm) { barIm.style.width = '0%'; barIm.textContent = ''; }
        
        // 4. 其他统计
        const statStepsEl = document.getElementById('stat-steps');
        const statRarityEl = document.getElementById('stat-rarity');
        if (statStepsEl) statStepsEl.textContent = this.actualSteps;
        if (statRarityEl) {
            // 全网稀有度 = 该结局在随机推演下的真实触发概率
            // （由 5,000,000 次蒙特卡洛模拟统计得出，E16 为专项测得的极低概率）
            const rarity = (GameApp.ENDING_RARITY && GameApp.ENDING_RARITY[endingId] != null)
                ? GameApp.ENDING_RARITY[endingId] : 1.0;
            // 概率较大时保留一位小数，极小概率（<0.1%）保留两位，便于显示
            statRarityEl.textContent = rarity >= 0.1 ? rarity.toFixed(1) : rarity.toFixed(2);
        }
        
        // 每次显示结局时重新生成二维码
        this.generateQRCode();
        
        // 5. 显示容器
        document.getElementById('ending-screen').classList.remove('hidden');
        const rewindBtn = document.getElementById('rewind-btn');
        if (this.history && this.history.length > 0 && !['E01', 'E11', 'E13'].includes(endingId)) {
            rewindBtn.classList.remove('hidden');
        } else {
            rewindBtn.classList.add('hidden');
        }
        document.body.style.overflow = 'hidden';
        document.documentElement.style.overflow = 'hidden';
        
        setTimeout(() => {
            this.endingScreen.classList.add('visible');
            
            // 触发进度条动画
            setTimeout(() => {
                if (barCf) { barCf.style.width = cfRatio + '%'; barCf.textContent = cfRatio + '%'; }
                if (barRs) { barRs.style.width = rsRatio + '%'; barRs.textContent = rsRatio + '%'; }
                if (barAp) { barAp.style.width = apRatio + '%'; barAp.textContent = apRatio + '%'; }
                if (barIm) { barIm.style.width = imRatio + '%'; barIm.textContent = imRatio + '%'; }
            }, 300);
            
            // 触发印章特效 (1.5秒后进度条涨完)
            setTimeout(() => {
                const stamp = document.getElementById('brutal-stamp');
                if (stamp) {
                    stamp.classList.remove('hidden');
                    stamp.classList.add('stamp-drop-anim');
                }
            }, 1800);
            
        }, 50);
    }
    
    saveScreenshot() {
        const shareCard = document.getElementById('share-card');
        const oldTransform = shareCard.style.transform;
        
        const endingScreen = document.getElementById('ending-screen');
        if (endingScreen) endingScreen.scrollTop = 0;
        
        shareCard.style.transform = 'none';
        shareCard.classList.add('no-noise');
        
        // Stop animation on stamp before capturing to prevent html2canvas scale bug
        const stamp = document.getElementById('brutal-stamp');
        if (stamp) {
            stamp.classList.remove('stamp-drop-anim');
            stamp.style.opacity = '1';
            stamp.style.transform = 'rotate(-15deg) scale(1)';
        }
        
        // 截图前再次确认二维码已经以 <img> 形式存在
        this.generateQRCode();
        
        this.saveBtn.textContent = '生成中...';
        
        try {
            html2canvas(shareCard, {
                backgroundColor: null,
                scale: window.devicePixelRatio || 2, // Restored high res scale
                useCORS: false,
                allowTaint: true,
                scrollY: 0
            }).then(canvas => {
                const finishRender = (imgUrl, blob) => {
                    let overlay = document.getElementById('screenshot-overlay');
                    if (!overlay) {
                        overlay = document.createElement('div');
                        overlay.id = 'screenshot-overlay';
                        document.body.appendChild(overlay);

                        overlay.addEventListener('click', (e) => {
                            // 点击图片或下载链接不关闭，其他空白处关闭
                            if (e.target.tagName === 'IMG' || e.target.tagName === 'A') return;
                            overlay.classList.remove('show');
                        });
                    }

                    const fileName = '青史另说_历史命运签.png';

                    overlay.innerHTML = `
                        <div class="overlay-hint" style="color:white; font-size:1.05rem; margin-bottom:16px; text-shadow:0 2px 4px rgba(0,0,0,0.8); font-weight:bold; text-align:center;">生成成功！点击下方按钮下载，或长按图片保存</div>
                        <img src="${imgUrl}" class="generated-image" alt="历史命运签" style="max-width:90%; max-height:70vh; border-radius:12px; box-shadow:0 10px 30px rgba(0,0,0,0.8); pointer-events:auto;"/>
                        <a href="${imgUrl}" download="${fileName}" class="download-link" id="download-link">⬇ 点击下载图片</a>
                        <div class="overlay-close" style="color:rgba(255,255,255,0.6); font-size:0.85rem; margin-top:18px;">点击空白处关闭</div>
                    `;

                    // iOS Safari 不支持 <a download>，回退到新窗口打开让用户长按保存
                    const dlLink = overlay.querySelector('#download-link');
                    if (dlLink && /iPad|iPhone|iPod/.test(navigator.userAgent)) {
                        dlLink.addEventListener('click', (ev) => {
                            ev.preventDefault();
                            window.open(imgUrl, '_blank');
                        });
                    }

                    overlay.style.position = 'fixed';
                    overlay.style.top = '0';
                    overlay.style.left = '0';
                    overlay.style.width = '100vw';
                    overlay.style.height = '100vh';
                    overlay.style.background = 'rgba(0, 0, 0, 0.95)';
                    overlay.style.zIndex = '999999';
                    overlay.style.display = 'flex';
                    overlay.style.flexDirection = 'column';
                    overlay.style.alignItems = 'center';
                    overlay.style.justifyContent = 'center';
                    overlay.style.padding = '20px';
                    overlay.style.boxSizing = 'border-box';

                    overlay.classList.add('show');

                    shareCard.style.transform = oldTransform;
                    shareCard.classList.remove('no-noise');
                    this.saveBtn.textContent = '保存图片';
                };

                // 优先使用 Blob URL —— 移动端浏览器对 Blob URL 图片更容易给出
                // 「保存图片」「下载」等长按菜单项；data URL 则常被限制。
                if (canvas.toBlob) {
                    canvas.toBlob(blob => {
                        if (!blob) {
                            try {
                                finishRender(canvas.toDataURL('image/png'), null);
                            } catch (e) {
                                alert('图片导出失败: ' + e.message);
                            }
                            return;
                        }
                        const blobUrl = URL.createObjectURL(blob);
                        finishRender(blobUrl, blob);
                    }, 'image/png');
                } else {
                    let dataUrl;
                    try {
                        dataUrl = canvas.toDataURL('image/png');
                    } catch (e) {
                        alert('图片导出失败: ' + e.message);
                        throw e;
                    }
                    finishRender(dataUrl, null);
                }
            }).catch(err => {
                alert('长图生成失败: ' + (err.message || err));
                this.saveBtn.textContent = '保存失败';
                shareCard.style.transform = oldTransform;
                shareCard.classList.remove('no-noise');
                setTimeout(() => this.saveBtn.textContent = '保存图片', 2000);
            });
        } catch (syncErr) {
            alert('截图引擎崩溃: ' + (syncErr.message || syncErr));
            this.saveBtn.textContent = '保存失败';
            shareCard.style.transform = oldTransform;
            shareCard.classList.remove('no-noise');
            setTimeout(() => this.saveBtn.textContent = '保存图片', 2000);
        }
    }
    
    restartGame() {
        this.endingScreen.classList.add('hidden');
        document.body.style.overflow = '';
        document.documentElement.style.overflow = '';
        
        this.history = [];
        this.scores = { C: 0, F: 0, R: 0, S: 0, A: 0, P: 0, I: 0, M: 0 };
        setTimeout(() => {
            this.endingScreen.classList.add('hidden');
            // 重新洗牌：每次重置都换一套主节点
            this.mainSequence = this.pickMainSequence();
            this.mainIndex = 0;
            this.currentNodeId = this.mainSequence[0];
            this.maxSteps = this.mainSequence.length;
            this.actualSteps = 1;
            this.scores = { C: 0, F: 0, R: 0, S: 0, A: 0, P: 0, I: 0, M: 0 };
            this.renderNode(this.currentNodeId);
        }, 400);
    }
}

// ===== 各结局「全网稀有度」= 真实触发概率（%）=====
// 数据来源：对完整推演流程（50抽30 主线随机抽签、M01 固定首步、反事实直连各自子线
//  自由发展、三国为唯一共享交汇、7 步存活下限）进行 1,000,000 次蒙特卡洛统计。
// 三国类结局（三国提前/三方共和）最常见——多路汇入的必然之局；中后期专属结局需刻意推演，
// 属稀有收藏，极稀有者以 0.01% 作为可读下限展示。
GameApp.ENDING_RARITY = {
    "E01": 3.16,   // 炎汉正统
    "E02": 22.33,   // 西楚短世
    "E03": 0.44,   // 秦制重演
    "E04": 2.33,   // 列国并立
    "E05": 6.68,   // 三国提前
    "E06": 4.25,   // 南北裂变
    "E07": 5.73,   // 外戚王朝
    "E08": 0.06,   // 豪强共和
    "E09": 0.01,   // 改制崩溃
    "E10": 0.36,   // 续命中兴
    "E11": 0.06,   // 提前盛世
    "E12": 4.18,   // 草原反噬
    "E13": 3.81,   // 楚朝盛世
    "E14": 6.66,   // 三方共和
    "E15": 5.19,   // 江东南楚
    "E16": 0.01,   // 新朝中兴
    "E17": 0.57,   // 吕氏女主
    "E18": 0.01,   // 盐铁官国
    "E19": 0.01,   // 宦竖乱政
    "E20": 3.58,   // 佛国东渐
    "E21": 3.19,   // 谶纬神国
    "E22": 6.63,   // 竹简帝国
    "E23": 0.01,   // 商殖之邦
    "E24": 3.58,   // 西域一体
    "E25": 6.75,   // 士人共治
    "E26": 0.01,   // 州牧裂土
    "E27": 4.09,   // 禅代循环
    "E28": 3.15,   // 曹魏早立
    "E29": 0.02,   // 直言盛世
    "E30": 3.18   // 逐鹿无主
};

// WeChat detection logic
function checkWeChat() {
    const isWechat = /MicroMessenger/i.test(navigator.userAgent);
    if (isWechat) {
        let wechatOverlay = document.createElement('div');
        wechatOverlay.style.position = 'fixed';
        wechatOverlay.style.top = '0';
        wechatOverlay.style.left = '0';
        wechatOverlay.style.width = '100vw';
        wechatOverlay.style.height = '100vh';
        wechatOverlay.style.background = 'rgba(0,0,0,0.95)';
        wechatOverlay.style.zIndex = '9999999';
        wechatOverlay.style.display = 'flex';
        wechatOverlay.style.flexDirection = 'column';
        wechatOverlay.style.alignItems = 'center';
        wechatOverlay.style.paddingTop = '80px';
        wechatOverlay.style.color = '#fff';
        wechatOverlay.style.fontSize = '20px';
        wechatOverlay.style.lineHeight = '1.8';
        wechatOverlay.style.textAlign = 'center';
        wechatOverlay.style.backdropFilter = 'blur(10px)';
        
        wechatOverlay.innerHTML = `
            <div style="position:absolute; top:20px; right:20px; font-size:40px; color:#d4af37;">↗</div>
            <div style="margin-top: 20px; font-weight: bold; color: #d4af37; font-size: 24px;">检测到微信环境</div>
            <div style="font-size: 16px; margin-top: 20px; color: #ccc;">由于微信严格限制了高清长图的生成<br>为了获得完美的截图和保存体验<br><br>请点击右上角 <span style="display:inline-block; letter-spacing:2px; font-weight:bold; color:#fff;">•••</span><br>选择 <span style="color:#d4af37; font-weight:bold;">【在默认浏览器中打开】</span></div>
            <div style="margin-top: 40px; font-size: 14px; color: #666;">（如 Safari 或 Chrome）</div>
        `;
        document.body.appendChild(wechatOverlay);
    }
}

function showIntroModal() {
    return new Promise(resolve => {
        const modal = document.getElementById('intro-modal');
        const btn = document.getElementById('intro-confirm-btn');
        if (!modal || !btn) { resolve(); return; }
        btn.addEventListener('click', () => {
            modal.classList.add('fade-out');
            setTimeout(() => {
                modal.classList.add('hidden');
                resolve();
            }, 500);
        }, { once: true });
    });
}

window.addEventListener('DOMContentLoaded', async () => {
    checkWeChat();
    await showIntroModal();
    new GameApp();
});
