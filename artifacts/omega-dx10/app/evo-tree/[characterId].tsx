import React, { useMemo, useRef, useEffect } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity, Dimensions, Image, Animated, Easing,
} from 'react-native';
import { useLocalSearchParams, router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Feather } from '@expo/vector-icons';
import { useColors } from '@/hooks/useColors';
import {
  CHARACTERS, EVOLUTIONS, ALTERNATE_EVOLUTIONS, EXTRA_ALTERNATE_EVOLUTIONS, FUSIONS,
  RARITY_COLORS, RARITY_LABELS, RarityId, TAMERS,
} from '@/constants/gameData';
import { getCharacter } from '@/constants/extendedCharacters';
import { CharacterAvatar } from '@/components/GameComponents';
import { pixelStyle } from '@/constants/pixelStyle';
import { useGame } from '@/context/GameContext';

// ─── Stage sizes ─────────────────────────────────────────────────────────────

const STAGE_AVATAR_SIZE: Record<RarityId, number> = {
  EGG:       52,
  BABY:      60,
  TRAINING:  68,
  COMMON:    76,
  RARE:      82,
  EPIC:      88,
  LEGENDARY: 92,
  ULTRA:     96,
  BURST:     96,
};

// ─── Tree data structure ──────────────────────────────────────────────────────

type TreeNode = {
  id: string;
  children: TreeNode[];
};

function buildReverseMap(): Record<string, string[]> {
  const rev: Record<string, string[]> = {};
  for (const [fromId, { evolvesTo }] of Object.entries(EVOLUTIONS)) {
    if (!rev[evolvesTo]) rev[evolvesTo] = [];
    rev[evolvesTo].push(fromId);
  }
  for (const [fromId, { evolvesTo }] of Object.entries(ALTERNATE_EVOLUTIONS)) {
    if (!rev[evolvesTo]) rev[evolvesTo] = [];
    if (!rev[evolvesTo].includes(fromId)) rev[evolvesTo].push(fromId);
  }
  for (const [fromId, { evolvesTo }] of Object.entries(EXTRA_ALTERNATE_EVOLUTIONS)) {
    if (!rev[evolvesTo]) rev[evolvesTo] = [];
    if (!rev[evolvesTo].includes(fromId)) rev[evolvesTo].push(fromId);
  }
  return rev;
}

function findRoot(charId: string, reverseMap: Record<string, string[]>, visited = new Set<string>()): string {
  if (visited.has(charId)) return charId;
  visited.add(charId);
  const predecessors = reverseMap[charId];
  if (!predecessors || predecessors.length === 0) return charId;
  return findRoot(predecessors[0], reverseMap, visited);
}

function buildTreeNode(charId: string, visited: Set<string>): TreeNode {
  const mainNext  = EVOLUTIONS[charId]?.evolvesTo;
  const altNext   = ALTERNATE_EVOLUTIONS[charId]?.evolvesTo;
  const alt2Next  = EXTRA_ALTERNATE_EVOLUTIONS[charId]?.evolvesTo;

  // Collect ALL unique evolution targets that haven't been visited yet
  const targets: string[] = [];
  if (mainNext && !visited.has(mainNext)) {
    targets.push(mainNext);
  }
  if (altNext && altNext !== mainNext && !visited.has(altNext)) {
    targets.push(altNext);
  }
  if (alt2Next && alt2Next !== mainNext && alt2Next !== altNext && !visited.has(alt2Next)) {
    targets.push(alt2Next);
  }

  // Mark all targets as visited BEFORE recursing to prevent cycles
  const nextVisited = new Set(visited);
  for (const t of targets) nextVisited.add(t);

  return {
    id: charId,
    children: targets.map(t => buildTreeNode(t, nextVisited)),
  };
}

// ─── Animated lens-flare glow behind avatar ───────────────────────────────────

function LensFlareAura({ size, tintColor }: { size: number; tintColor?: string }) {
  const rotate = useRef(new Animated.Value(0)).current;
  const pulse  = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    Animated.loop(
      Animated.timing(rotate, {
        toValue: 1,
        duration: 8000,
        easing: Easing.linear,
        useNativeDriver: false,
      }),
    ).start();

    Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 1.18,
          duration: 1800,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: false,
        }),
        Animated.timing(pulse, {
          toValue: 0.88,
          duration: 1800,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: false,
        }),
      ]),
    ).start();
  }, []);

  const spin = rotate.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });
  const flareSize = size * 2.2;

  return (
    <Animated.Image
      source={require('@/assets/images/lens-flare.webp')}
      tintColor={tintColor}
      style={{
        position: 'absolute',
        width: flareSize,
        height: flareSize,
        opacity: 0.32,
        transform: [{ rotate: spin }, { scale: pulse }],
      }}
      resizeMode="contain"
    />
  );
}

// ─── Single Digimon card ──────────────────────────────────────────────────────

function DigiCard({
  charId,
  isCurrent,
  size,
  tamerAccent,
}: {
  charId: string;
  isCurrent: boolean;
  size: number;
  tamerAccent?: string;
}) {
  const colors = useColors();

  const char = getCharacter(charId) ?? CHARACTERS[charId];
  const name = char?.name ?? charId;
  const rarity = (char?.rarity ?? 'COMMON') as RarityId;
  const stageColor = RARITY_COLORS[rarity] ?? '#888';

  const fusionPartner = FUSIONS[charId]?.partner;
  const fusionName = fusionPartner
    ? (getCharacter(fusionPartner) ?? CHARACTERS[fusionPartner])?.name ?? fusionPartner
    : null;

  return (
    <View style={[cardStyles.wrap, { maxWidth: size + 24 }]}>
      <View style={[cardStyles.stagePill, { backgroundColor: `${stageColor}22`, borderColor: stageColor }, pixelStyle]}>
        <Text style={[cardStyles.stagePillText, { color: stageColor }]}>
          {RARITY_LABELS[rarity] ?? rarity}
        </Text>
      </View>

      <View style={[cardStyles.avatarWrap, { width: size, height: size }]}>
        {isCurrent && <LensFlareAura size={size} tintColor={tamerAccent} />}
        <CharacterAvatar characterId={charId} size={size} />
      </View>

      <Text
        style={[cardStyles.name, { color: isCurrent ? stageColor : colors.foreground }]}
        numberOfLines={2}
      >
        {name}
      </Text>

      {fusionName && (
        <View style={[cardStyles.fusionBadge, { backgroundColor: '#e879f922', borderColor: '#e879f966' }]}>
          <Text style={[cardStyles.fusionText, { color: '#e879f9' }]}>+ {fusionName}</Text>
        </View>
      )}
    </View>
  );
}

const cardStyles = StyleSheet.create({
  wrap: { alignItems: 'center', gap: 5 },
  stagePill: {
    borderWidth: 1, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 2,
    alignItems: 'center', alignSelf: 'center',
  },
  stagePillText: { fontSize: 9, fontWeight: '800', letterSpacing: 0.3 },
  avatarWrap: { alignItems: 'center', justifyContent: 'center' },
  name: { fontSize: 11, fontWeight: '700', textAlign: 'center' },
  fusionBadge: { borderWidth: 1, borderRadius: 6, paddingHorizontal: 5, paddingVertical: 1 },
  fusionText: { fontSize: 9, fontWeight: '700' },
});

// ─── Connector arrow ──────────────────────────────────────────────────────────

function ConnectorArrow({ color }: { color: string }) {
  return (
    <View style={connStyles.wrap}>
      <View style={[connStyles.line, { backgroundColor: color }]} />
      <Feather name="chevron-down" size={12} color={color} />
    </View>
  );
}

const connStyles = StyleSheet.create({
  wrap: { alignItems: 'center', paddingVertical: 2 },
  line: { width: 2, height: 14 },
});

// ─── Branch split connector (N-way) ──────────────────────────────────────────

function SplitConnector({ color, count }: { color: string; count: number }) {
  const legWidth = Math.min(100 / count, 50);
  return (
    <View style={splitStyles.forkWrap}>
      <View style={[splitStyles.stem, { backgroundColor: color }]} />
      <View style={[splitStyles.hBar, { backgroundColor: color, width: `${legWidth * count}%` as any }]} />
      <View style={[splitStyles.legsRow, { width: `${legWidth * count}%` as any }]}>
        {Array.from({ length: count }).map((_, i) => (
          <View key={i} style={[splitStyles.leg, { backgroundColor: color }]} />
        ))}
      </View>
    </View>
  );
}

const splitStyles = StyleSheet.create({
  forkWrap: { alignItems: 'center', width: '100%', paddingHorizontal: 24, marginTop: 4 },
  stem:     { width: 2, height: 12 },
  hBar:     { height: 2, alignSelf: 'center' },
  legsRow:  { flexDirection: 'row', justifyContent: 'space-around', alignSelf: 'center' },
  leg:      { width: 2, height: 12 },
});

// ─── Recursive tree node view ─────────────────────────────────────────────────

function TreeNodeView({
  node,
  currentId,
  availWidth,
  tamerAccent,
}: {
  node: TreeNode;
  currentId: string;
  availWidth: number;
  tamerAccent?: string;
}) {
  const colors = useColors();
  const char = getCharacter(node.id) ?? CHARACTERS[node.id];
  const rarity = (char?.rarity ?? 'COMMON') as RarityId;
  const size = Math.round(Math.min((STAGE_AVATAR_SIZE[rarity] ?? 76) * 0.85, availWidth - 20));

  const { children } = node;
  const childCount = children.length;
  const childW = childCount > 1
    ? Math.floor((availWidth - 4 * (childCount - 1)) / childCount)
    : availWidth;

  return (
    <View style={{ alignItems: 'center', width: availWidth }}>
      <DigiCard charId={node.id} isCurrent={node.id === currentId} size={size} tamerAccent={tamerAccent} />

      {childCount === 1 && (
        <>
          <ConnectorArrow color={colors.border} />
          <TreeNodeView node={children[0]} currentId={currentId} availWidth={availWidth} tamerAccent={tamerAccent} />
        </>
      )}

      {childCount > 1 && (
        <>
          <SplitConnector color={colors.border} count={childCount} />
          <View style={{
            flexDirection: 'row',
            width: availWidth,
            justifyContent: 'space-around',
            alignItems: 'flex-start',
          }}>
            {children.map(child => (
              <TreeNodeView
                key={child.id}
                node={child}
                currentId={currentId}
                availWidth={childW}
                tamerAccent={tamerAccent}
              />
            ))}
          </View>
        </>
      )}
    </View>
  );
}

// ─── Main Screen ──────────────────────────────────────────────────────────────

export default function EvoTreeScreen() {
  const { characterId } = useLocalSearchParams<{ characterId: string }>();
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const screenW = Dimensions.get('window').width;
  const { customCharsRevision, tamerId } = useGame();
  const tamerAccent = TAMERS.find(t => t.id === tamerId)?.accentColor;

  const root = useMemo(() => {
    if (!characterId) return null;
    const reverseMap = buildReverseMap();
    const rootId = findRoot(characterId, reverseMap);
    return buildTreeNode(rootId, new Set([rootId]));
  }, [characterId, customCharsRevision]);

  const charName = useMemo(() => {
    if (!characterId) return '';
    const c = getCharacter(characterId) ?? CHARACTERS[characterId];
    return c?.name ?? characterId;
  }, [characterId, customCharsRevision]);

  const treeWidth = screenW - 32;

  return (
    <View style={[styles.screen, { backgroundColor: colors.background }]}>
      <View style={[
        styles.header,
        { paddingTop: insets.top + 8, backgroundColor: colors.card, borderBottomColor: colors.border },
      ]}>
        <TouchableOpacity style={styles.backBtn} onPress={() => router.back()}>
          <Feather name="arrow-left" size={22} color={colors.foreground} />
        </TouchableOpacity>
        <View style={styles.headerCenter}>
          <Image source={require('@/assets/images/evo-tree-icon.png')} style={{ width: 18, height: 18 }} />
          <Text style={[styles.headerTitle, { color: colors.foreground }]} numberOfLines={1}>
            Árvore Evolutiva
          </Text>
        </View>
        <View style={{ width: 40 }} />
      </View>

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 32 }]}
        showsVerticalScrollIndicator={false}
        horizontal={false}
      >
        <Text style={[styles.subtitle, { color: colors.mutedForeground }]}>
          {charName}
        </Text>

        {root ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ alignItems: 'flex-start' }}
          >
            <TreeNodeView node={root} currentId={characterId ?? ''} availWidth={treeWidth} tamerAccent={tamerAccent} />
          </ScrollView>
        ) : (
          <View style={styles.emptyWrap}>
            <Feather name="alert-circle" size={32} color={colors.mutedForeground} />
            <Text style={[styles.emptyText, { color: colors.mutedForeground }]}>
              Linha evolutiva não encontrada.
            </Text>
          </View>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: {
    flexDirection: 'row', alignItems: 'center',
    paddingHorizontal: 12, paddingBottom: 12, borderBottomWidth: 1,
  },
  backBtn: { width: 40, height: 36, justifyContent: 'center' },
  headerCenter: {
    flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
  },
  headerTitle: { fontSize: 16, fontWeight: '700' },
  content: { alignItems: 'center', paddingTop: 20, paddingHorizontal: 16 },
  subtitle: {
    fontSize: 12, marginBottom: 20, textAlign: 'center',
    letterSpacing: 0.5, textTransform: 'uppercase',
  },
  emptyWrap: { alignItems: 'center', gap: 12, marginTop: 60 },
  emptyText: { fontSize: 13, textAlign: 'center' },
});
