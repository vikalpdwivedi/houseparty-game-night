import { Route, Routes } from 'react-router-dom';
import { Party } from './components/PartyBackground';
import Host from './screens/Host';
import Join from './screens/Join';
import TV from './screens/TV';
import Landing from './screens/Welcome';

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Party><Landing /></Party>} />
      <Route path="/tv/:sessionId" element={<Party><TV /></Party>} />
      <Route path="/host/:sessionId" element={<Host />} />
      <Route path="/join/:sessionId" element={<Party><Join /></Party>} />
      <Route path="*" element={<Party><Landing /></Party>} />
    </Routes>
  );
}
