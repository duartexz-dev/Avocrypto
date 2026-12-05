let moeda = "brl";
let consultasMercadoAtivas = 0;
let mercadoComErro = false;

const hostsImagemCoinGecko = new Set([
    "coin-images.coingecko.com",
    "assets.coingecko.com"
]);

function criarElemento(tag, className = "") {
    const element = document.createElement(tag);
    if (className) {
        element.className = className;
    }
    return element;
}

function inserirTexto(parent, tag, className, value) {
    const element = criarElemento(tag, className);
    element.textContent = value == null ? "" : String(value);
    parent.append(element);
    return element;
}

function textoCoinGecko(value) {
    return value == null ? "" : String(value);
}

function imagemCoinGecko(url, name, className = "", loading = null) {
    const wrapper = criarElemento("div", className);
    const image = document.createElement("img");
    const label = textoCoinGecko(name);

    image.alt = `Logo da ${label}`;
    if (loading) {
        image.loading = loading;
    }

    try {
        const parsedUrl = new URL(url);
        if (parsedUrl.protocol === "https:" && hostsImagemCoinGecko.has(parsedUrl.hostname)) {
            image.src = parsedUrl.href;
            wrapper.append(image);
        }
    } catch (error) {
        // URL ausente ou inválida: mantém o espaço do ícone sem carregar origem externa.
    }

    return wrapper;
}

function numeroCoinGecko(value) {
    const number = Number(value);
    return Number.isFinite(number) ? number : 0;
}

function criarVariacao(value, className = "change", tagName = "span") {
    const variation = numeroCoinGecko(value);
    const classes = [className, variation >= 0 ? "positive" : "negative"].filter(Boolean);
    const element = criarElemento(tagName, classes.join(" "));
    element.textContent = `${variation >= 0 ? "↑" : "↓"} ${Math.abs(variation).toFixed(2)}%`;
    return element;
}


function mostrarEstadoCoinGecko(container, message, type = "status", loading = false) {
    const state = criarElemento("p", "state-message" + (type === "error" ? " error-state" : ""));
    state.setAttribute("role", type === "error" ? "alert" : "status");

    if (loading) {
        state.append(criarElemento("span", "loading-indicator"));
    }

    const description = criarElemento("span");
    description.textContent = message;
    state.append(description);
    container.replaceChildren(state);
}

function iniciarCarregamentoCoinGecko(container, message) {
    container.setAttribute("aria-busy", "true");
    mostrarEstadoCoinGecko(container, message, "status", true);
}

function atualizarStatusMercado(state) {
    if (!marketStatus || !marketStatusText) return;

    const source = "Fonte: CoinGecko · " + moeda.toUpperCase();
    marketStatus.setAttribute("data-state", state);

    if (state === "loading") {
        marketStatusText.textContent = source + " · Atualizando";
    } else if (state === "error") {
        marketStatusText.textContent = source + " · Falha na consulta";
    } else {
        marketStatusText.textContent = source;
    }
}

function iniciarConsultaMercado() {
    if (consultasMercadoAtivas === 0) {
        mercadoComErro = false;
    }

    consultasMercadoAtivas += 1;
    atualizarStatusMercado("loading");
}

function finalizarConsultaMercado(sucesso) {
    if (!sucesso) {
        mercadoComErro = true;
    }

    consultasMercadoAtivas = Math.max(0, consultasMercadoAtivas - 1);
    if (consultasMercadoAtivas === 0) {
        atualizarStatusMercado(mercadoComErro ? "error" : "success");
    }
}

async function obterJsonCoinGecko(url) {
    const resposta = await fetch(url);
    if (!resposta.ok) {
        throw new Error("A CoinGecko respondeu com HTTP " + resposta.status + ".");
    }

    try {
        return await resposta.json();
    } catch (error) {
        throw new Error("A CoinGecko retornou uma resposta JSON inválida.");
    }
}

function validarListaMercado(dados) {
    if (!Array.isArray(dados)) {
        throw new Error("A resposta da CoinGecko não contém uma lista de ativos.");
    }

    const listaValida = dados.every((crypto) =>
        crypto &&
        typeof crypto === "object" &&
        typeof crypto.name === "string" &&
        typeof crypto.current_price === "number" &&
        Number.isFinite(crypto.current_price)
    );

    if (!listaValida) {
        throw new Error("A lista recebida da CoinGecko contém dados incompletos.");
    }
}

function validarDetalheMercado(dados) {
    const preco = dados?.market_data?.current_price?.[moeda];
    if (
        !dados ||
        typeof dados.id !== "string" ||
        typeof dados.name !== "string" ||
        typeof dados.symbol !== "string" ||
        !Number.isFinite(preco)
    ) {
        throw new Error("A resposta da CoinGecko não contém os dados de mercado esperados.");
    }
}

function formatarValorDisponivel(value, maximumFractionDigits = 2) {
    return Number.isFinite(value) ? formatarMoeda(value, maximumFractionDigits) : "—";
}


/* =========================================================
   TOP 3
========================================================= */

function formatarMoeda(valor, maximumFractionDigits = 2) {
    const locale = moeda === "brl" ? "pt-BR" : "en-US";

    return new Intl.NumberFormat(locale, {
        style: "currency",
        currency: moeda.toUpperCase(),
        minimumFractionDigits: Math.min(2, maximumFractionDigits),
        maximumFractionDigits
    }).format(numeroCoinGecko(valor));
}

async function rankingTop3() {
    const ranking3 = document.getElementById("rankingtop3");
    if (!ranking3) return;

    let sucesso = false;
    iniciarConsultaMercado();
    iniciarCarregamentoCoinGecko(ranking3, "Carregando os ativos em destaque...");

    try {
        const dados = await obterJsonCoinGecko(
            "https://api.coingecko.com/api/v3/coins/markets?vs_currency=" + moeda + "&order=market_cap_desc&per_page=3&page=1"
        );
        validarListaMercado(dados);

        if (dados.length === 0) {
            mostrarEstadoCoinGecko(ranking3, "Nenhum ativo disponível no momento.");
            sucesso = true;
            return;
        }

        ranking3.replaceChildren();

        dados.forEach((crypto) => {
            const name = textoCoinGecko(crypto.name);
            const column = criarElemento("div", "col-12 col-md-6 col-xl-4");
            const card = criarElemento("div", "crypto-card");
            const cardTop = criarElemento("div", "card-top");
            const coinInfo = criarElemento("div", "coin-info");
            const coinDetails = criarElemento("div");
            const favorite = criarElemento("button", "star-button");
            const star = criarElemento("i", "bi bi-star");

            favorite.type = "button";
            favorite.setAttribute("aria-label", "Adicionar " + name + " aos favoritos");
            favorite.append(star);
            coinInfo.append(
                imagemCoinGecko(crypto.image, name, "coin-icon", "lazy"),
                coinDetails
            );
            inserirTexto(coinDetails, "h3", "", name);
            inserirTexto(coinDetails, "span", "", textoCoinGecko(crypto.symbol).toUpperCase());
            cardTop.append(coinInfo, favorite);
            const price = criarElemento("div", "price");
            price.textContent = formatarMoeda(crypto.current_price, 8);
            card.append(
                cardTop,
                price,
                criarVariacao(crypto.price_change_percentage_24h, "change", "div"),
                criarElemento("div", "mini-chart")
            );
            card.lastElementChild.append(criarElemento("div", "chart-line"));
            column.append(card);
            ranking3.append(column);
        });

        sucesso = true;
    } catch (error) {
        console.error("Não foi possível carregar os ativos em destaque.", error);
        mostrarEstadoCoinGecko(ranking3, "Não foi possível carregar os ativos agora. Tente novamente mais tarde.", "error");
    } finally {
        ranking3.setAttribute("aria-busy", "false");
        finalizarConsultaMercado(sucesso);
    }
}

async function buscarBitcoin() {
    const result = document.getElementById("ResultSearch");
    const searchInput = document.getElementById("cryptoSearch");
    if (!result || !searchInput) return;

    const nameCrypto = searchInput.value.trim().toLowerCase();
    if (!nameCrypto) {
        result.replaceChildren();
        result.setAttribute("aria-busy", "false");
        return;
    }

    let sucesso = false;
    iniciarConsultaMercado();
    iniciarCarregamentoCoinGecko(result, "Consultando o ativo na CoinGecko...");

    try {
        const dados = await obterJsonCoinGecko(
            "https://api.coingecko.com/api/v3/coins/" + encodeURIComponent(nameCrypto)
        );
        validarDetalheMercado(dados);

        const id = textoCoinGecko(dados.id);
        const nome = textoCoinGecko(dados.name);
        const simbolo = textoCoinGecko(dados.symbol);
        const imagem = dados.image?.small;
        const marketData = dados.market_data;
        const marketCap = marketData.market_cap?.[moeda];
        const volume = marketData.total_volume?.[moeda];
        const variacao24h = Number.isFinite(marketData.price_change_percentage_24h)
            ? marketData.price_change_percentage_24h
            : 0;
        const maxima24h = marketData.high_24h?.[moeda];
        const minima24h = marketData.low_24h?.[moeda];
        const preco = marketData.current_price[moeda];

        const cryptoResult = criarElemento("div", "crypto-result p-3");
        const resultHeader = criarElemento("div", "d-flex align-items-center justify-content-between gap-3");
        const tableCoin = criarElemento("div", "table-coin d-flex align-items-center gap-3");
        const resultInfo = criarElemento("div", "crypto-result-info");
        const resultPrice = criarElemento("div", "crypto-result-price");
        const resultMeta = criarElemento("div", "crypto-result-meta");

        tableCoin.append(imagemCoinGecko(imagem, nome, "coin-icon small"), resultInfo);
        inserirTexto(resultInfo, "strong", "", nome);
        inserirTexto(resultInfo, "small", "", simbolo);
        resultPrice.append(
            criarElemento("strong"),
            criarVariacao(variacao24h, "", "small")
        );
        resultPrice.firstElementChild.textContent = formatarMoeda(preco, 8);
        resultHeader.append(tableCoin, resultPrice);

        [
            ["Market Cap", formatarValorDisponivel(marketCap, 0)],
            ["Volume 24h", formatarValorDisponivel(volume, 0)],
            ["Máxima 24h", formatarValorDisponivel(maxima24h, 8)],
            ["Mínima 24h", formatarValorDisponivel(minima24h, 8)]
        ].forEach(([label, value]) => {
            const item = criarElemento("div");
            inserirTexto(item, "span", "", label);
            inserirTexto(item, "strong", "", value);
            resultMeta.append(item);
        });

        cryptoResult.append(resultHeader, resultMeta);
        result.replaceChildren(cryptoResult);
        sucesso = true;
    } catch (error) {
        console.error("Não foi possível consultar o ativo.", error);
        mostrarEstadoCoinGecko(result, "Não foi possível consultar esse ativo. Confira o identificador e tente novamente.", "error");
    } finally {
        result.setAttribute("aria-busy", "false");
        finalizarConsultaMercado(sucesso);
    }
}

let input = document.getElementById("cryptoSearch");

document.addEventListener("keydown", (event) => {
    const target = event.target;
    const isEditing = target instanceof HTMLElement
        && (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName));

    if (event.key === "/" && !isEditing && !event.altKey && !event.ctrlKey && !event.metaKey) {
        event.preventDefault();
        input.focus();
    }
});

input.addEventListener("keydown", (event) => {

    if (event.key === "Enter") {

        buscarBitcoin();

    }

});



async function rankingTop100() {
    const ranking100 = document.getElementById("ranking100");
    if (!ranking100) return;

    let sucesso = false;
    iniciarConsultaMercado();
    iniciarCarregamentoCoinGecko(ranking100, "Carregando o ranking de mercado...");

    try {
        const dados = await obterJsonCoinGecko(
            "https://api.coingecko.com/api/v3/coins/markets?vs_currency=" + moeda + "&order=market_cap_desc&per_page=100&page=1"
        );
        validarListaMercado(dados);

        if (dados.length === 0) {
            mostrarEstadoCoinGecko(ranking100, "Nenhum ativo disponível no ranking no momento.");
            sucesso = true;
            return;
        }

        ranking100.replaceChildren();

        dados.forEach((crypto, index) => {
            const name = textoCoinGecko(crypto.name);
            const row = criarElemento("div", "table-row");
            inserirTexto(row, "span", "rank", index + 1);
            const coin = criarElemento("div", "table-coin");
            const details = criarElemento("div");

            coin.append(imagemCoinGecko(crypto.image, name, "coin-icon small", "lazy"), details);
            inserirTexto(details, "strong", "", name);
            inserirTexto(details, "small", "", textoCoinGecko(crypto.symbol).toUpperCase());
            const price = criarElemento("strong");
            price.textContent = formatarMoeda(crypto.current_price, 8);
            const marketCap = criarElemento("strong");
            marketCap.textContent = formatarValorDisponivel(crypto.market_cap, 0);
            row.append(
                coin,
                price,
                criarVariacao(crypto.price_change_percentage_24h, ""),
                marketCap
            );
            ranking100.append(row);
        });

        sucesso = true;
    } catch (error) {
        console.error("Não foi possível carregar o ranking de mercado.", error);
        mostrarEstadoCoinGecko(ranking100, "Não foi possível carregar o ranking agora. Tente novamente mais tarde.", "error");
    } finally {
        ranking100.setAttribute("aria-busy", "false");
        finalizarConsultaMercado(sucesso);
    }
}

const currencyToggle = document.getElementById("currencyToggle");
const currencyCodes = document.querySelectorAll("[data-currency-code]");
const marketStatus = document.getElementById("marketStatus");
const marketStatusText = document.getElementById("marketStatusText");

try {
    const savedCurrency = localStorage.getItem("avocrypto-currency");
    if (savedCurrency === "brl" || savedCurrency === "usd") {
        moeda = savedCurrency;
    }
} catch (error) {
    console.warn("A preferência de moeda não pôde ser carregada.", error);
}

function atualizarControlesMoeda() {
    const nextCurrency = moeda === "brl" ? "usd" : "brl";
    currencyToggle.querySelector("span").textContent = nextCurrency.toUpperCase();
    currencyToggle.setAttribute("aria-label", `Trocar para ${nextCurrency.toUpperCase()}`);
    atualizarStatusMercado(consultasMercadoAtivas > 0 ? "loading" : "source");
    currencyCodes.forEach((element) => {
        element.textContent = moeda.toUpperCase();
    });
}

atualizarControlesMoeda();

currencyToggle.addEventListener("click", () => {
    moeda = moeda === "brl" ? "usd" : "brl";
    atualizarControlesMoeda();

    try {
        localStorage.setItem("avocrypto-currency", moeda);
    } catch (error) {
        console.warn("A preferência de moeda não pôde ser salva.", error);
    }

    rankingTop100();
    rankingTop3();

    if (document.getElementById("cryptoSearch").value.trim()) {
        buscarBitcoin();
    }
});

rankingTop100();
rankingTop3();