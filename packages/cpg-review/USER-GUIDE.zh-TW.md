# CPG Review 繁體中文使用手冊

CPG Review 用來檢視 FHIR R4 PlanDefinition，並以流程圖呈現其中的行動。可從 IG 套件載入，或直接向 FHIR Server 搜尋；連接相容的臨床推論引擎後，也可以加入病人情境，執行 PlanDefinition `$apply` 並檢視結果。

> 本工具用於指引內容檢視與測試；執行結果仍須由合格專業人員判讀，不應直接作為臨床決策的唯一依據。介面目前使用英文，本手冊以粗體標示介面上的英文名稱。

## 目錄

- [開始之前](#開始之前)
- [啟動 CPG Review](#啟動-cpg-review)
- [匯入套件並選擇指引](#匯入套件並選擇指引)
- [檢視流程圖與資源內容](#檢視流程圖與資源內容)
- [設定端點](#設定端點)
- [選擇病人情境](#選擇病人情境)
- [執行指引與填寫問卷](#執行指引與填寫問卷)
- [資料保存與隱私](#資料保存與隱私)
- [常見問題](#常見問題)

## 開始之前

準備以下項目：

1. 選擇 **File** 或 **Rest** 時，需要一個包含至少一份可選取 PlanDefinition 的 FHIR R4 實作指南（IG）套件。建議使用 IG Publisher 產生的 `output/package.r4.tgz`；套件內的 PlanDefinition 應具有 `url`。選擇 **FHIR Server** 則不需要 IG 套件，但需要可由瀏覽器連線的 FHIR R4 Server，且至少有一份 PlanDefinition。
2. 現代瀏覽器與執行中的 CPG Review 服務。只檢視流程圖不需要執行 `$apply`。
3. 如需執行 `$apply`：可連線的相容 CPG 引擎，以及引擎所需的內容、術語及病人資料來源。引擎必須接受本工具傳送的 FHIR Parameters，並回傳 Bundle，或包含 Bundle 的 Parameters。
4. 如需使用套件內的測試病人：套件中需包含具有 `id` 的 Bundle，其 `entry` 內含有 Patient 資源；被選取的 Patient 也需要 `id`。若有多個 Patient，會使用第一個 Patient。

本工具不會因為匯入 IG 套件，就自動把套件內容部署到 CPG 引擎或 FHIR 伺服器；執行時仍須確保引擎能從指定的內容端點解析所需資源。

## 啟動 CPG Review

如果管理員已提供服務網址，直接用瀏覽器開啟即可。

### 本機開發模式

需要 Node.js 22.x 與 npm。在專案根目錄執行：

```powershell
npm install
npm run dev --workspace @reason-framework/cpg-review
```

開啟 <http://localhost:3000>。結束時，在啟動服務的終端機按 `Ctrl+C`。相依套件應從 monorepo 根目錄安裝。

### Docker

在專案根目錄的 Bash 環境執行：

```bash
./bin/docker-build-cpg-review
./bin/docker-run-cpg-review
```

開啟 <http://localhost:3000>。若要使用其他主機連接埠，例如 3001，可改用 `HOST_PORT=3001 ./bin/docker-run-cpg-review`，並開啟 <http://localhost:3001>。

Docker 方式需要 Docker 與可執行 Bash 的環境。若使用者、瀏覽器、CPG Review 容器及 FHIR 服務位於不同主機，請確認各端點對實際發送請求的一方都可連線。

## 匯入套件並選擇指引

1. 在 **Select FHIR package type** 選擇套件來源：
   - **File**：點選或拖曳一個 `.tgz` 套件至上傳區域。
   - **Rest**：輸入可下載套件的 `http://` 或 `https://` 網址，例如套件登錄服務的套件網址。停止輸入後，系統會嘗試下載並解壓縮。
   - **FHIR Server**：輸入 FHIR R4 Server 的基底網址，例如 `https://example.org/fhir`。CPG Review 會直接搜尋伺服器上的 PlanDefinition，並讀取搜尋結果的後續分頁；不會下載或解析 IG 套件。
2. 等待來源處理完成。若使用 File 或 Rest，且套件包含可用的病人 Bundle，成功訊息會顯示索引到的數量；FHIR Server 模式會顯示載入的 PlanDefinition 數量。
3. 在 **Select plan definition** 選擇指引，再按 **View Content**。

清單以 `CPG Pathway`、`CPG Strategy`、`CPG Recommendation`、一般 `Plan Definition` 的順序分類，同類依標題排序。這些分類來自資源的 profile。

一次只能選取一個本機套件。按檔案旁的刪除圖示或 **Reset** 可清除目前的匯入表單與儲存的套件；切換 **File**／**Rest**／**FHIR Server** 也會重設匯入資料及病人歷史。FHIR Server 搜尋由瀏覽器直接發出，因此伺服器需允許該網站來源的 CORS 請求。流程圖頁面的 **Upload** 可返回匯入頁；若目前仍有可檢視的指引，**Review** 可返回流程圖。

## 檢視流程圖與資源內容

- 流程圖中的節點表示指引的行動或相關資源。點選節點可在側邊面板檢視內容。
- 若 PlanDefinition 或 RequestGroup 形成循環參照，流程圖會在相應節點顯示 **circular reference; expansion stopped**，並停止展開該分支。
- 使用流程圖控制按鈕縮放、調整視野；也可利用左下角縮圖定位。展開／收合按鈕可切換整體展開狀態；可展開節點上的向下圖示可展開其子節點。
- 在側邊面板可切換 **Text** 與 **JSON**。**Text** 顯示格式化的屬性；Questionnaire 會以唯讀問卷呈現。透過內容中的連結可繼續檢視可解析的相關資源，並使用返回按鈕回到上一層。
- 拖曳流程圖與側邊面板之間的分隔線可調整寬度；按面板右上角的關閉圖示可關閉面板。

## 設定端點

在流程圖頁按 **Add Context**，展開 **FHIR Endpoints Configuration**。請依實際部署環境修改下列設定：

| 欄位                     | 用途                                                               | 預設值                                                |
| ------------------------ | ------------------------------------------------------------------ | ----------------------------------------------------- |
| **Data Endpoint**        | 搜尋病人；作為 `$apply` 的病人資料端點。使用病人 Bundle 時可留空。 | `http://localhost:8080/fhir`                          |
| **Apply Version**        | instance-level 操作使用 R4 或 R5；不會改變 type-level 或自訂操作網址。 | `R4`                                                  |
| **CPG Engine Endpoint**  | 執行 PlanDefinition `$apply` 的完整操作網址。                      | `http://localhost:8080/fhir/PlanDefinition/$r5.apply` |
| **Content Endpoint**     | 供引擎解析內容資源。                                               | `http://localhost:8080/fhir`                          |
| **Terminology Endpoint** | 供引擎進行術語查詢，例如值集展開與代碼驗證。                       | `http://localhost:8080/fhir`                          |

預設值只是範例，不代表服務已啟動。CPG Engine Endpoint 的預設網址是 type-level；因此即使 **Apply Version** 預設為 R4，也不會改動該網址。使用既有 type-level 或自訂引擎時，請提供該引擎要求的 Content、Terminology，以及 Bundle 或 Data Endpoint。使用下方的 FHIR R4 instance-level `$apply` 時，FHIR Server 會依 subject 取得資料，並使用伺服器端設定的內容與術語來源。

### 使用 FHIR Server 作為 CPG Engine

一般 FHIR Server 不一定能執行 CPG。若使用 FHIR R4 標準的 instance-level `$apply`，請確認伺服器支援該操作並能讀取 subject 的病人資料。將 **CPG Engine Endpoint** 設為包含 `{id}` 的網址範本，例如 `https://fhir.example.org/fhir/PlanDefinition/{id}/$apply`；送出時 CPG Review 會以目前選取的 PlanDefinition ID 取代 `{id}`。

在 **Add Context** → **FHIR Endpoints Configuration** 設定：

| 欄位                     | 設定方式                                                                                                                |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------------- |
| **Apply Version**        | 選擇 R4 或 R5；instance-level 分別使用伺服器的 `$apply` 或 `$r5.apply` 操作。                                           |
| **CPG Engine Endpoint**  | `https://fhir.example.org/fhir/PlanDefinition/{id}/$apply`。送出時 `{id}` 會替換為所選 PlanDefinition 的 `id`。         |
| **Data Endpoint**        | 用於在瀏覽器搜尋病人；通常設為 FHIR Server 基底網址。操作只傳送 subject，FHIR Server 必須能從自己的資料來源解析該病人。 |
| **Content Endpoint**     | 標準 instance-level 操作不會接收此欄位；引擎伺服器需自行設定內容資源來源。                                              |
| **Terminology Endpoint** | 標準 instance-level 操作不會接收此欄位；引擎伺服器需自行設定術語服務。                                                  |

Instance-level 網址範本必須在 `PlanDefinition/` 與 `$apply` 操作之間包含獨立的 `{id}` 路徑段，例如 `PlanDefinition/{id}/$apply`；送出時會以所選 PlanDefinition 的 `id` 取代它，若資源沒有 `id` 或範本格式不正確，操作會失敗。Instance-level 操作會以 FHIR `Parameters` 傳送 subject，不會傳送 PlanDefinition 資源、病人 Bundle，或 Data／Content／Terminology Endpoint 參數；伺服器必須能以該 PlanDefinition ID 及 subject 執行操作。若 PlanDefinition 來自本機套件，請確認相同 ID 的資源已存在於引擎伺服器。此模式不能使用套件內的病人 Bundle，請選擇可由引擎伺服器解析的病人。標準 FHIR R4 操作回傳 CarePlan，CPG Review 會將其活動呈現在流程圖；若 CarePlan 內含 RequestGroup，也會使用該資源顯示結果。若伺服器使用 type-level `$apply` 或自訂參數／回應格式，請依伺服器文件設定；不含 `{id}` 的網址會沿用既有 type-level 請求格式。

版本選擇僅切換 instance-level `$apply` 與 `$r5.apply` 操作名稱，其他自訂操作及 type-level 網址不受影響；不會轉換伺服器或資源的 FHIR 版本。`$r5.apply` 必須由目標伺服器提供，且不是所有伺服器的標準 R5 操作路徑。工具目前以 R4 資源處理流程圖，尚未支援將原生 R5 RequestOrchestration 繪製為流程圖；可查看原始 Response JSON。設定會保存在瀏覽器；舊的 instance-level `$r5.apply` 設定會預選 R5。

若同一台 FHIR Server 也提供病人搜尋，可將 **Data Endpoint** 設為它的基底網址；從 **FHIR Server** 直接載入 PlanDefinition 不會自動填入端點，也不代表該伺服器支援 `$apply`。請勿保留 `localhost:8080` 範例值，除非伺服器確實使用該位址與操作路徑。

病人搜尋由瀏覽器直接連到 Data Endpoint；`$apply` 則由 CPG Review 伺服器轉送至引擎，內容、術語與資料端點也必須能被引擎存取。遠端瀏覽器與伺服器上的 `localhost` 可能不是同一台機器。搜尋跨來源 FHIR 服務時，該服務還需允許瀏覽器來源的 CORS 請求。

端點值會保存在瀏覽器中。**Context** 區塊的 **Reset** 會清除目前表單資料及已儲存的套用資料，並將端點恢復為預設值。不要在端點網址中放入密碼或存取權杖；目前畫面沒有獨立的認證欄位。

## 選擇病人情境

在 **Patient Context** 選擇可用的資料來源：

### FHIR Bundle

選擇 **FHIR Bundle**，從已匯入套件中的病人 Bundle 清單選取。可使用 **Search bundles** 依名稱、Bundle ID 或資源類型篩選，再點選項目或 **Select**。

此選項只列出已匯入 IG 套件內符合條件的 Bundle；目前並非獨立上傳任意病人 JSON 檔案的入口。選取後，Bundle 會作為情境資料傳給 `$apply`。

### FHIR Data Endpoint

選擇 **FHIR Data Endpoint**，在 **Search patients by name** 輸入姓名並選取結果。搜尋使用 Data Endpoint 的 FHIR Patient 名稱查詢；選取後會使用 `Patient/{id}` 作為 subject，執行時由引擎透過資料端點取得臨床資料。

### Recent

**Recent** 顯示最近選取的病人，可再次選取。**Clear history** 會清除病人歷史及目前套件的病人索引；若需要再次使用套件病人，請重新載入頁面或重新匯入套件。

選取病人後，預覽卡可顯示 **Overview**、**Medications**、**Conditions**、**Observations**、**Diagnostic Reports**、**Documents** 與 **Raw JSON**；顯示內容取決於所選資料。以端點搜尋選取時，預覽不會自動載入完整臨床資料。可按 **Clear** 取消選取目前病人。

## 執行指引與填寫問卷

1. 在 **Context** 步驟確認已選病人，以及 CPG Engine、Content、Terminology 端點。必須提供病人 Bundle 或 Data Endpoint，並有 subject。
2. 按 **Apply** 後，CPG Review 會將所選 PlanDefinition、subject、可用的病人 Bundle，以及設定的資料、內容與術語端點送至 CPG Engine 執行 `$apply`。若輸入有效，畫面會顯示 **Applying** 與轉動圖示；完成後轉到 **Questionnaire** 或 **Applied**。
3. 若回應含 QuestionnaireResponse，且能從其 `contained` 資源或回應 Bundle 找到對應 Questionnaire，系統會進入 **Questionnaire**。填寫或修改答案後按 **Confirm & Apply**，問卷與 QuestionnaireResponse 會加入情境資料，再次送出 `$apply`。
4. 若沒有可用的 Questionnaire 與 QuestionnaireResponse，系統會略過問卷步驟，直接進入 **Applied**。若看到 **Missing questionnaire**，表示回應沒有可供畫面使用的問卷及回應；按 **Ok** 可前往結果步驟。
5. 在 **Applied** 可選擇 **Edit Context**、**Edit Questionnaire Response** 或 **Return to Plan Definition**。流程圖頂端病人標籤旁的 **Edit** 可重新開啟情境面板；關閉病人標籤可清除目前套用結果並回到原始指引。

### Apply 會送出哪些資料

送出前會檢查病人情境、subject 及該模式所需的端點。未使用 `{id}` 的 type-level／自訂模式會以 FHIR `Parameters` 傳送 PlanDefinition、subject，以及有提供時的 Bundle 和資料、內容、術語端點。若使用 `{id}` 的 instance-level 模式，CPG Review 會將 ID 代入操作網址，只傳送 subject；PlanDefinition 與病人資料必須能由引擎伺服器端取得，不能使用套件內的病人 Bundle。缺少必要資料或端點、Bundle 格式無效，或服務回應錯誤時，畫面會顯示錯誤，不會進入成功結果步驟。

### 結果如何呈現

- 引擎回應可為 FHIR Bundle、CarePlan，或包含其中一者的 Parameters；CPG Review 會從中讀取相關資源。若回應中的 OperationOutcome 含 `error` 或 `fatal`，畫面會顯示 **Apply failed** 和診斷內容，保留原始回應，但不將不完整結果顯示為套用後流程圖。其他診斷也會列出。**Applied** 不代表每項建議均已執行，也不代表病人狀況已改善。
- 若 Bundle 中有 `instantiatesCanonical` 對應目前 PlanDefinition 的 RequestGroup，流程圖會依其行動呈現套用結果：可與原指引行動配對的行動會以醒目的連線顯示；未配對的原指引行動會淡化。若無法配對所有行動，流程圖會改以 RequestGroup 的行動呈現。這些視覺效果代表行動配對情形，不是臨床結果或完成狀態判定。
- 若回應 Bundle 沒有符合目前 PlanDefinition 的 RequestGroup，仍可能進入 **Applied**，但流程圖不一定有可顯示的套用行動。實際呈現取決於 CPG Engine 回傳的 Bundle 內容。
- 結果步驟會列出正規化後的 FHIR 資源、RequestGroup 行動及可用狀態。**Request JSON** 與 **Response JSON** 預設收合，展開可分別檢視送往引擎的 FHIR Parameters 和引擎原始回應；內容可能包含敏感病人資料。
- 點選流程圖節點可在側邊面板查看對應行動或 FHIR 資源；可切換 **Text** 與 **JSON** 檢視。流程圖頂端也會顯示目前的 subject。

目前不支援 request orchestration。問卷重新套用時，伺服器程式另有固定傳送 Questionnaire 至 `http://0.0.0.0:8080/fhir/` 的嘗試；部署在其他環境時，請先確認問卷資源可供引擎取得，勿假設已自動寫入所設定的 Content Endpoint。

## 資料保存與隱私

- 成功匯入的壓縮套件儲存在瀏覽器的 IndexedDB；重新載入時會嘗試還原。已選取的指引與部分設定使用瀏覽器儲存空間。
- 病人歷史可能包含 Patient 或完整 Bundle JSON；端點設定及部分套用情境也可能保存在瀏覽器中。這些資料可能包含敏感個人或健康資訊。
- 請優先使用去識別化或測試資料，避免在共用電腦或不受信任的環境處理真實病人資料，並遵循組織的存取與資料保護規範。
- **Reset**、**Clear history** 與病人卡的 **Clear** 清除範圍不同，不能保證清除所有瀏覽器資料。若需完整移除本工具在該網站的本機資料，請依瀏覽器設定清除該網站的資料；這也會移除儲存的套件及設定。
- IndexedDB 與其他瀏覽器儲存空間仍受容量及隱私設定限制。若出現無法儲存的警告，當前頁面仍可檢視，但重新載入或關閉後可能需要重新匯入。

## 常見問題

### 無法上傳或找不到 PlanDefinition

確認檔案是有效的 FHIR R4 IG `.tgz` 套件，而非一般 JSON 或 ZIP；套件內至少要有可選取且具有 canonical `url` 的 PlanDefinition。本機一次只能選取一個套件；請先移除舊檔或按 **Reset**。

### Rest 套件無法下載

確認網址以 `http://` 或 `https://` 開頭，且 CPG Review 伺服器可連線並取得 gzip 套件，而非 HTML 頁面或其他格式。檢查網路、網址及套件服務狀態。

### FHIR Server 找不到 PlanDefinition 或出現 CORS 錯誤

確認輸入的是 FHIR R4 Server 基底網址（不是 IG 套件網址），伺服器支援 `PlanDefinition` 搜尋，且瀏覽器可連線並允許 CPG Review 網站來源的 CORS 請求。FHIR Server 模式只直接載入 PlanDefinition 搜尋結果；套件內的測試病人 Bundle 不會因此載入。

### 病人 Bundle 選項無法使用

此選項只會列出套件中有 `id`、且包含 Patient 的 Bundle。若套件沒有符合條件的資料，請改用 **FHIR Data Endpoint**；若已清除歷史，請重新載入或重新匯入套件。

### 搜尋不到病人或出現網路／CORS 錯誤

確認 Data Endpoint 是瀏覽器可存取的 FHIR 基底網址、伺服器支援 Patient 名稱查詢，且允許此網站來源的 CORS。檢查病人姓名、服務狀態與瀏覽器開發者工具顯示的網路錯誤。

### Apply 失敗或沒有預期結果

確認已選取病人，並提供有效 Bundle 或 Data Endpoint；檢查 CPG Engine、Content、Terminology 網址及實際 `$apply` 路徑。確認引擎可存取所需資源與病人資料、支援所傳入的參數，且回傳可用的 FHIR Bundle。可先查看畫面錯誤訊息及服務端日誌。

### 顯示儲存空間不足或重新載入後資料消失

檢查瀏覽器是否封鎖網站儲存、使用私人瀏覽模式或已達儲存額度；依組織規範移除不再需要的網站資料後重新匯入。若仍顯示無法儲存，當次檢視不代表套件已成功保存在瀏覽器。

### Docker 環境無法連接 FHIR 服務

確認瀏覽器能連接 Data Endpoint，且 CPG Review 容器與 CPG 引擎能分別連接其所需端點。Docker 映像會將送往後端的本機位址轉換為 `host.docker.internal`；不同環境可能仍需調整網路與服務監聽設定。
