export default function Scorecard({ cards }) {
  if (!cards.length) return <p className="empty">The scorecard fills in once the first ball is bowled.</p>;
  return [...cards].reverse().map((card) => (
    <article className="card" key={card.innings}>
      <h3>{card.team} <span>{card.runs}/{card.wickets} ({card.overs})</span></h3>
      <table>
        <thead><tr><th scope="col">Batter</th><th scope="col">Runs</th><th scope="col">Balls</th><th scope="col">4s</th><th scope="col">6s</th><th scope="col">SR</th></tr></thead>
        <tbody>
          {card.batting.map((p) => (
            <tr key={p.name}>
              <th scope="row">{p.name}<small>{p.out ?? 'not out'}</small></th>
              <td><b>{p.runs}</b></td><td>{p.balls}</td><td>{p.fours}</td><td>{p.sixes}</td><td>{p.strikeRate}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="extras">Extras {card.extras}. Run rate {card.runRate}.</p>
      <table>
        <thead><tr><th scope="col">Bowler</th><th scope="col">Overs</th><th scope="col">Runs</th><th scope="col">Wkts</th><th scope="col">Econ</th></tr></thead>
        <tbody>
          {card.bowling.map((p) => (
            <tr key={p.name}><th scope="row">{p.name}</th><td>{p.overs}</td><td>{p.runs}</td><td><b>{p.wickets}</b></td><td>{p.economy}</td></tr>
          ))}
        </tbody>
      </table>
    </article>
  ));
}
