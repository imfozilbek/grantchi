import { createServer } from "node:http";
let n = 0;
createServer((req, res) => {
  let body = "";
  req.on("data", (d) => (body += d)).on("end", () => {
    const user = JSON.parse(body).messages.find((m) => m.role === "user").content;
    const title = (user.match(/^Title: (.*)$/m)?.[1] ?? "Imkoniyat").slice(0, 90);
    const url = user.match(/^Source URL: (\S+)/m)?.[1];
    n++;
    const deadline = new Date(Date.now() + (20 + n * 5) * 864e5).toISOString().slice(0, 10);
    const card = {
      is_opportunity: true, skip_reason: null,
      title_uz: title, summary_uz: `${title} — sinov kartasi: mahalliy zanjirni tekshirish uchun yaratildi.`,
      type: ["scholarship", "competition", "grant", "hackathon"][n % 4], levels: ["bachelor", "master"], fields_uz: ["har qanday"],
      host_countries: ["ONLINE"], eligibility: "all", funding: "full", funding_details_uz: null,
      deadline, deadline_text: deadline, requirements_uz: ["18 yoshdan katta"], documents_uz: ["Pasport", "Motivatsion xat"],
      official_url: url, confidence: 0.8,
    };
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ choices: [{ message: { content: JSON.stringify(card) } }] }));
  });
}).listen(8788, () => console.log("ai stub on 8788"));
