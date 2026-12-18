import React from 'react';
import { List, ListItem } from '@/gui/component/List';

export interface CampaignMissionView {
    scenario: string;
    stageName: string;
    title: string;
    briefing?: string;
    completed: boolean;
    unlocked: boolean;
}

interface CampaignViewProps {
    strings: {
        get(key: string, ...args: any[]): string;
    };
    sideLabel: string;
    missions: CampaignMissionView[];
    selectedScenario?: string;
    onSelectMission: (scenario: string) => void;
}

const panelStyle: React.CSSProperties = {
    background: 'rgba(0, 0, 0, 0.72)',
    border: '1px solid rgba(160, 190, 255, 0.45)',
    padding: '12px',
    boxSizing: 'border-box',
    overflowY: 'auto',
};

export const CampaignView: React.FC<CampaignViewProps> = ({ strings, sideLabel, missions, selectedScenario, onSelectMission }) => {
    const selected = missions.find((mission) => mission.scenario === selectedScenario);
    const listTitle = (strings.get('GUI:CampaignMissions') || 'Missions') + ' - ' + sideLabel;
    return (<div style={{ display: 'flex', width: '100%', height: '100%', gap: '16px', padding: '16px', boxSizing: 'border-box' }}>
      <div style={{ flex: '0 0 40%', display: 'flex', flexDirection: 'column', minHeight: 0, ...panelStyle }}>
        <List title={listTitle}>
          {missions.map((mission, index) => (<ListItem key={mission.scenario} selected={mission.scenario === selectedScenario} disabled={!mission.unlocked} onClick={() => mission.unlocked && onSelectMission(mission.scenario)}>
              <span>{`${index + 1}. ${mission.title}`}</span>
              {mission.completed ? <span style={{ marginLeft: '8px', opacity: 0.8 }}>[{strings.get('GUI:CampaignDone') || 'Done'}]</span> : null}
            </ListItem>))}
        </List>
        {missions.length === 0 ? <div>{strings.get('GUI:CampaignNoMissions') || 'No missions found.'}</div> : null}
      </div>
      <div style={{ flex: '1 1 auto', minHeight: 0, ...panelStyle }}>
        {selected ? (<>
            <h2 style={{ marginTop: 0 }}>{selected.title}</h2>
            <p style={{ whiteSpace: 'pre-wrap', lineHeight: 1.5 }}>{selected.briefing || (strings.get('GUI:CampaignNoBriefing') || 'No briefing.')}</p>
            {!selected.unlocked ? <p style={{ opacity: 0.8 }}>{strings.get('GUI:CampaignLocked') || 'Finish the previous mission first.'}</p> : null}
          </>) : (<p>{strings.get('GUI:CampaignSelectMission') || 'Select a mission.'}</p>)}
      </div>
    </div>);
};
