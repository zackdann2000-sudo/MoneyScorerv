// Gera src/lib/__fixtures__/understat-epl.html no formato real do Understat:
// cada byte do JSON escapado como \xNN dentro de JSON.parse('...').
// Este arquivo NÃO é cálculo de produção — é gerador de fixture de teste.
import { writeFileSync } from "node:fs";

const teams = {
  "89": {
    id: "89",
    title: "Manchester City",
    history: [
      { h_a: "h", xG: "2.41", xGA: "0.87" },
      { h_a: "a", xG: "1.77", xGA: "1.12" },
      { h_a: "h", xG: "2.05", xGA: "0.94" },
    ],
  },
  "82": {
    id: "82",
    title: "Arsenal",
    history: [
      { h_a: "h", xG: "1.95", xGA: "0.71" },
      { h_a: "a", xG: "1.33", xGA: "0.85" },
    ],
  },
  "75": { id: "75", title: "Everton", history: [{ h_a: "a", xG: "0.88", xGA: "1.92" }] },
  "99": { id: "99", title: "Time Sem Jogo", history: [] },
  "100": { id: "100", title: "Time Com Xg Invalido", history: [{ h_a: "h", xG: "abc", xGA: null }] },
};

const players = [
  { id: "1", player_name: "Erling Haaland", games: "20", time: "1800", goals: "18", xG: "17.42", shots: "64", team_title: "Manchester City", position: "F" },
  { id: "2", player_name: "Bukayo Saka", games: "18", time: "1500", goals: "9", xG: "7.85", shots: "48", team_title: "Arsenal", position: "F" },
  { id: "3", player_name: "Jogador Sem Jogo", games: "0", time: "0", goals: "0", xG: "0", shots: "0", team_title: "Everton", position: "M" },
  { id: "4", player_name: "Jogador Xg Invalido", games: "10", time: "900", goals: "2", xG: "abc", shots: "12", team_title: "Everton", position: "M" },
  { id: "5", player_name: "Atletico Nunez", games: "4", time: "200", goals: "1", xG: "2.0", shots: "8", team_title: "Arsenal", position: "M" },
];

const enc = (o) =>
  JSON.stringify(o)
    .split("")
    .map((c) => "\\x" + c.charCodeAt(0).toString(16).padStart(2, "0"))
    .join("");

const html = [
  "<!DOCTYPE html>",
  "<html><head><title>EPL</title></head><body>",
  "<script>",
  "\tvar teamsData = JSON.parse('" + enc(teams) + "');",
  "\tvar playersData = JSON.parse('" + enc(players) + "');",
  "\tvar datesData = JSON.parse('\\x5B\\x5D');",
  "</script>",
  "</body></html>",
].join("\n");

const destino = new URL("../src/lib/__fixtures__/understat-epl.html", import.meta.url);
writeFileSync(destino, html);
console.log("fixture gravado:", html.length, "bytes");
