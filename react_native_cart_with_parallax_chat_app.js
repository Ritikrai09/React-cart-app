// App.js
// React Native cart implementation with parallax product cards and an in‑app chat support modal.
// ✅ Focus: performance, error handling, edge cases, and clear comments without removing any necessary code.
// NOTE: This is a single-file demo for quick copy/paste into a fresh RN project. Adjust imports and assets as needed.

import React, { useMemo, useReducer, useRef, useCallback, useEffect, useState } from 'react';
import {
  SafeAreaView,
  StatusBar,
  View,
  Text,
  FlatList,
  Image,
  TouchableOpacity,
  StyleSheet,
  Dimensions,
  Animated,
  Easing,
  Modal,
  TextInput,
  Alert,
  Platform,
} from 'react-native';

/***********************
 * Types & Constants
 ***********************/
const { width } = Dimensions.get('window');
const CARD_H = 340; // Visual card height
const CARD_SPACING = 16; // Spacing between cards
const IMG_H = 220; // Image height inside the card (used by parallax)
const MAX_QTY_PER_ITEM = 10; // Edge case cap

// Mock catalog (trend-forward tees) — using remote images for demo.
// In production, consider a CDN with width params to optimize payloads.
const PRODUCTS = [
  {
    id: 'tee-neo-001',
    name: 'Neo Noir Street Tee',
    price: 999,
    rating: 4.6,
    inStock: true,
    // Bold, high‑contrast noir aesthetic. Oversized fit.
    description: 'Matte-black oversized tee with glossy typographic print. 240 GSM cotton. Street-ready and breathable.',
    image: { uri: 'https://images.unsplash.com/photo-1539533018447-63fcce2678e3?q=80&w=1600&auto=format&fit=crop' },
  },
  {
    id: 'tee-pastel-002',
    name: 'Pastel Vibes Graphic Tee',
    price: 899,
    rating: 4.4,
    inStock: true,
    description: 'Soft pastel gradient with minimalist line art. 220 GSM combed cotton. Relaxed boxy fit.',
    image: { uri: 'https://images.unsplash.com/photo-1539533076571-58e3b8fbd7a0?q=80&w=1600&auto=format&fit=crop' },
  },
  {
    id: 'tee-glitch-003',
    name: 'Glitch Matrix Tee',
    price: 1199,
    rating: 4.7,
    inStock: false, // Demonstrate edge case: out of stock
    description: 'RGB glitch motif with puff-print layers for subtle depth. 240 GSM. Limited drop.',
    image: { uri: 'https://images.unsplash.com/photo-1512436991641-6745cdb1723f?q=80&w=1600&auto=format&fit=crop' },
  },
  {
    id: 'tee-core-004',
    name: 'Core Minimal Tee',
    price: 799,
    rating: 4.2,
    inStock: true,
    description: 'Clean chest logotype with micro-text at hem. 200 GSM. Everyday essential.',
    image: { uri: 'https://images.unsplash.com/photo-1564466809058-bf4114d55376?q=80&w=1600&auto=format&fit=crop' },
  },
  {
    id: 'tee-retro-005',
    name: 'Retro Arcade Tee',
    price: 1099,
    rating: 4.5,
    inStock: true,
    description: 'Pixel-type neon palette inspired by 90s arcades. 230 GSM. Regular fit.',
    image: { uri: 'https://images.unsplash.com/photo-1516826957135-700dedea698c?q=80&w=1600&auto=format&fit=crop' },
  },
];

/***********************
 * Cart State (Reducer + Context‑like pattern inside file)
 ***********************/
const initialCart = {
  items: /** @type {Record<string, { id: string; name: string; price: number; qty: number }> } */ ({}),
};

function cartReducer(state, action) {
  try {
    switch (action.type) {
      case 'ADD': {
        const { product } = action;
        if (!product?.id) return state; // Defensive: malformed payload
        if (!product.inStock) {
          Alert.alert('Out of stock', 'This item is currently unavailable.');
          return state;
        }
        const prev = state.items[product.id]?.qty ?? 0;
        const nextQty = Math.min(prev + 1, MAX_QTY_PER_ITEM);
        return {
          ...state,
          items: {
            ...state.items,
            [product.id]: {
              id: product.id,
              name: product.name,
              price: product.price,
              qty: nextQty,
            },
          },
        };
      }
      case 'REMOVE': {
        const { id } = action;
        if (!state.items[id]) return state; // No-op if not in cart
        const copy = { ...state.items };
        delete copy[id];
        return { ...state, items: copy };
      }
      case 'UPDATE_QTY': {
        const { id, qty } = action;
        if (!state.items[id]) return state;
        // Clamp quantity and auto-remove if set to 0
        const clamped = Math.max(0, Math.min(qty, MAX_QTY_PER_ITEM));
        if (clamped === 0) {
          const copy = { ...state.items };
          delete copy[id];
          return { ...state, items: copy };
        }
        return {
          ...state,
          items: { ...state.items, [id]: { ...state.items[id], qty: clamped } },
        };
      }
      case 'CLEAR':
        return initialCart;
      default:
        return state;
    }
  } catch (err) {
    // Safety net for unexpected reducer failures
    console.error('Cart reducer error', err);
    Alert.alert('Something went wrong', 'We could not update the cart. Please try again.');
    return state;
  }
}

/***********************
 * Utility helpers
 ***********************/
const formatINR = (n) => `₹${(n / 1).toFixed(0)}`; // Simple display helper; adjust to i18n if needed

const computeCartTotals = (items) => {
  let total = 0;
  let count = 0;
  for (const k in items) {
    const it = items[k];
    total += it.price * it.qty;
    count += it.qty;
  }
  return { total, count };
};

/***********************
 * ParallaxCard Component (memoized for performance)
 ***********************/
const ParallaxCard = React.memo(function ParallaxCard({ item, index, scrollY, onAdd, onRemove, inCartQty }) {
  // Each card calculates its vertical position relative to scroll to produce a subtle parallax effect.
  const inputRange = [
    (index - 1) * (CARD_H + CARD_SPACING),
    index * (CARD_H + CARD_SPACING),
    (index + 1) * (CARD_H + CARD_SPACING),
  ];

  // Translate the image a bit slower than the scroll for depth illusion.
  const translateY = scrollY.interpolate({
    inputRange,
    outputRange: [-20, 0, 20], // tweak for desired parallax strength
    extrapolate: 'clamp',
  });

  const scale = scrollY.interpolate({
    inputRange,
    outputRange: [0.98, 1, 0.98],
    extrapolate: 'clamp',
  });

  return (
    <Animated.View style={[styles.card, { transform: [{ scale }] }]}> 
      <View style={styles.imageWrap}>
        <Animated.Image
          source={item.image}
          style={[styles.image, { transform: [{ translateY }] }]}
          resizeMode="cover"
          // Note: Consider react-native-fast-image for better caching in production.
        />
        {!item.inStock && (
          <View style={styles.outBadge}>
            <Text style={styles.outText}>OUT OF STOCK</Text>
          </View>
        )}
      </View>

      <View style={styles.meta}>
        <View style={{ flex: 1 }}>
          <Text numberOfLines={1} style={styles.title}>{item.name}</Text>
          <Text numberOfLines={2} style={styles.desc}>{item.description}</Text>
          <Text style={styles.price}>{formatINR(item.price)}</Text>
        </View>

        <View style={styles.ctaRow}>
          <TouchableOpacity
            accessibilityLabel={`Add ${item.name} to cart`}
            onPress={() => onAdd(item)}
            disabled={!item.inStock}
            style={[styles.addBtn, !item.inStock && { opacity: 0.6 }]}
          >
            <Text style={styles.addBtnText}>Add</Text>
          </TouchableOpacity>

          {inCartQty > 0 && (
            <View style={styles.qtyPill}>
              <TouchableOpacity onPress={() => onRemove(item.id)} style={styles.qtyBtn}>
                <Text style={styles.qtyBtnText}>−</Text>
              </TouchableOpacity>
              <Text style={styles.qtyText}>{inCartQty}</Text>
              <TouchableOpacity onPress={() => onAdd(item)} style={styles.qtyBtn}>
                <Text style={styles.qtyBtnText}>＋</Text>
              </TouchableOpacity>
            </View>
          )}
        </View>
      </View>
    </Animated.View>
  );
});

/***********************
 * Chat Support (lightweight, in‑app)
 ***********************/
function ChatSupport({ visible, onClose }) {
  const [messages, setMessages] = useState([
    { id: 'm1', from: 'bot', text: 'Hi! I\'m here to help. Ask me about sizes, shipping, or returns.' },
  ]);
  const [input, setInput] = useState('');
  const [isTyping, setIsTyping] = useState(false);

  const send = useCallback(() => {
    const trimmed = input.trim();
    if (!trimmed) return;
    const userMsg = { id: String(Date.now()), from: 'you', text: trimmed };
    setMessages((prev) => [...prev, userMsg]);
    setInput('');

    // Simulate async bot response with error handling.
    setIsTyping(true);
    const timeout = setTimeout(() => {
      try {
        // Simple FAQ logic; replace with real API if available.
        const low = trimmed.toLowerCase();
        let reply = "I'm not sure yet. Could you rephrase?";
        if (low.includes('size')) reply = 'Most tees are true-to-size. For an oversized look, pick one size up.';
        else if (low.includes('shipping')) reply = 'Standard shipping: 3-5 business days. Express: 1-2 days.';
        else if (low.includes('return')) reply = '30-day hassle-free returns on unworn items with tags.';
        else if (low.includes('fabric') || low.includes('gsm')) reply = 'Premium 200–240 GSM combed cotton. Breathable and soft-touch.';
        setMessages((prev) => [...prev, { id: String(Date.now() + 1), from: 'bot', text: reply }]);
      } catch (e) {
        // If parsing/logic fails for any reason
        setMessages((prev) => [
          ...prev,
          { id: String(Date.now() + 2), from: 'bot', text: 'Hmm, something went wrong. Please try again.' },
        ]);
      } finally {
        setIsTyping(false);
      }
    }, 600);

    // Cleanup if component unmounts mid-timeout
    return () => clearTimeout(timeout);
  }, [input]);

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={styles.chatWrap}>
        <View style={styles.chatHeader}>
          <Text style={styles.chatTitle}>Chat Support</Text>
          <TouchableOpacity onPress={onClose}>
            <Text style={styles.chatClose}>Close</Text>
          </TouchableOpacity>
        </View>

        <FlatList
          data={messages}
          keyExtractor={(m) => m.id}
          renderItem={({ item }) => (
            <View style={[styles.bubble, item.from === 'you' ? styles.bubbleYou : styles.bubbleBot]}>
              <Text style={[styles.bubbleText, item.from === 'you' ? styles.bubbleTextYou : styles.bubbleTextBot]}>
                {item.text}
              </Text>
            </View>
          )}
          contentContainerStyle={{ padding: 16 }}
          // Performance props
          removeClippedSubviews
          initialNumToRender={10}
          windowSize={5}
        />

        {isTyping && (
          <Text style={styles.typing}>Support is typing…</Text>
        )}

        <View style={styles.chatInputRow}>
          <TextInput
            value={input}
            onChangeText={setInput}
            placeholder="Type your question…"
            style={styles.chatInput}
            returnKeyType="send"
            onSubmitEditing={send}
          />
          <TouchableOpacity onPress={send} style={styles.chatSend}>
            <Text style={styles.chatSendText}>Send</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    </Modal>
  );
}

/***********************
 * Cart Sheet (modal)
 ***********************/
function CartSheet({ visible, onClose, cartState, dispatch }) {
  const { items } = cartState;
  const data = useMemo(() => Object.values(items), [items]);
  const { total } = useMemo(() => computeCartTotals(items), [items]);

  const updateQty = (id, qty) => dispatch({ type: 'UPDATE_QTY', id, qty });
  const remove = (id) => dispatch({ type: 'REMOVE', id });

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.sheetBackdrop}>
        <View style={styles.sheet}>
          <View style={styles.sheetHeader}>
            <Text style={styles.sheetTitle}>Your Cart</Text>
            <TouchableOpacity onPress={onClose}><Text style={styles.sheetClose}>Close</Text></TouchableOpacity>
          </View>

          {data.length === 0 ? (
            <View style={styles.emptyBox}><Text style={styles.emptyText}>Your cart is empty.</Text></View>
          ) : (
            <>
              <FlatList
                data={data}
                keyExtractor={(it) => it.id}
                renderItem={({ item }) => (
                  <View style={styles.cartRow}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.cartName}>{item.name}</Text>
                      <Text style={styles.cartPrice}>{formatINR(item.price)}</Text>
                    </View>

                    <View style={styles.cartQtyRow}>
                      <TouchableOpacity onPress={() => updateQty(item.id, item.qty - 1)} style={styles.qtyBtnMini}><Text style={styles.qtyBtnText}>−</Text></TouchableOpacity>
                      <Text style={styles.cartQtyVal}>{item.qty}</Text>
                      <TouchableOpacity onPress={() => updateQty(item.id, item.qty + 1)} style={styles.qtyBtnMini}><Text style={styles.qtyBtnText}>＋</Text></TouchableOpacity>
                    </View>

                    <TouchableOpacity onPress={() => remove(item.id)} style={styles.removePill}><Text style={styles.removePillText}>Remove</Text></TouchableOpacity>
                  </View>
                )}
                // Performance props
                removeClippedSubviews
                initialNumToRender={10}
                windowSize={5}
              />

              <View style={styles.checkoutRow}>
                <View>
                  <Text style={styles.checkoutLabel}>Total</Text>
                  <Text style={styles.checkoutTotal}>{formatINR(total)}</Text>
                </View>
                <TouchableOpacity
                  onPress={() => {
                    try {
                      // Fake checkout with very basic failure simulation
                      if (total <= 0) {
                        Alert.alert('Nothing to checkout', 'Add items to your cart first.');
                        return;
                      }
                      const rnd = Math.random();
                      if (rnd < 0.1) throw new Error('Payment gateway unavailable');
                      Alert.alert('Success', 'Your order has been placed!');
                      dispatch({ type: 'CLEAR' });
                      onClose();
                    } catch (e) {
                      Alert.alert('Checkout failed', (e && e.message) || 'Please try again later.');
                    }
                  }}
                  style={styles.payBtn}
                >
                  <Text style={styles.payBtnText}>Checkout</Text>
                </TouchableOpacity>
              </View>
            </>
          )}
        </View>
      </View>
    </Modal>
  );
}

/***********************
 * Main App
 ***********************/
export default function App() {
  const [cartState, dispatch] = useReducer(cartReducer, initialCart);
  const scrollY = useRef(new Animated.Value(0)).current; // Shared animated value for parallax

  const [cartOpen, setCartOpen] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);

  // Derived counts and totals memoized for performance
  const { total, count } = useMemo(() => computeCartTotals(cartState.items), [cartState.items]);

  // Handlers memoized to avoid re-renders of children
  const add = useCallback((product) => dispatch({ type: 'ADD', product }), []);
  const removeOne = useCallback((id) => dispatch({ type: 'UPDATE_QTY', id, qty: (cartState.items[id]?.qty ?? 1) - 1 }), [cartState.items]);

  // Animated header that reacts to scroll (subtle elevation)
  const headerElev = scrollY.interpolate({
    inputRange: [0, 40],
    outputRange: [0, 6],
    extrapolate: 'clamp',
  });

  // Mount animation for aesthetic polish
  const mountAnim = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(mountAnim, { toValue: 1, duration: 420, easing: Easing.out(Easing.exp), useNativeDriver: true }).start();
  }, [mountAnim]);

  // Pre-calculate layout to improve list perf (fixed height items)
  const getItemLayout = useCallback((_, index) => ({
    length: CARD_H + CARD_SPACING,
    offset: (CARD_H + CARD_SPACING) * index,
    index,
  }), []);

  // Parallax scroll handler (useNativeDriver for 60fps when possible)
  const onScroll = useMemo(() => Animated.event(
    [{ nativeEvent: { contentOffset: { y: scrollY } } }],
    { useNativeDriver: true }
  ), [scrollY]);

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle={Platform.OS === 'ios' ? 'dark-content' : 'light-content'} />

      {/* Top App Bar */}
      <Animated.View style={[styles.topBar, { shadowOpacity: headerElev.interpolate({ inputRange: [0, 6], outputRange: [0, 0.2], extrapolate: 'clamp' }) }] }>
        <Text style={styles.brand}>TrendTee</Text>
        <View style={styles.topBarRight}>
          <TouchableOpacity accessibilityLabel="Open chat support" onPress={() => setChatOpen(true)} style={styles.iconBtn}>
            <Text style={styles.iconBtnText}>💬</Text>
          </TouchableOpacity>

          <TouchableOpacity accessibilityLabel="Open cart" onPress={() => setCartOpen(true)} style={styles.iconBtn}>
            <Text style={styles.iconBtnText}>🛒</Text>
            {count > 0 && (
              <View style={styles.badge}><Text style={styles.badgeText}>{count}</Text></View>
            )}
          </TouchableOpacity>
        </View>
      </Animated.View>

      {/* Product List with Parallax Cards */}
      <Animated.FlatList
        data={PRODUCTS}
        keyExtractor={(it) => it.id}
        renderItem={({ item, index }) => (
          <ParallaxCard
            item={item}
            index={index}
            scrollY={scrollY}
            onAdd={add}
            onRemove={removeOne}
            inCartQty={cartState.items[item.id]?.qty ?? 0}
          />
        )}
        contentContainerStyle={{ padding: CARD_SPACING }}
        ItemSeparatorComponent={() => <View style={{ height: CARD_SPACING }} />}
        onScroll={onScroll}
        scrollEventThrottle={16}
        showsVerticalScrollIndicator={false}
        // Performance tweaks for long lists
        initialNumToRender={5}
        windowSize={7}
        updateCellsBatchingPeriod={50}
        maxToRenderPerBatch={6}
        removeClippedSubviews
        getItemLayout={getItemLayout}
        ListFooterComponent={<View style={{ height: 24 }} />}
      />

      {/* Floating total bar (animated in) */}
      <Animated.View style={[styles.totalBar, { opacity: mountAnim, transform: [{ translateY: mountAnim.interpolate({ inputRange: [0, 1], outputRange: [20, 0] }) }] }] }>
        <Text style={styles.totalText}>Total: <Text style={{ fontWeight: '700' }}>{formatINR(total)}</Text></Text>
        <TouchableOpacity onPress={() => setCartOpen(true)} style={styles.viewCartBtn}>
          <Text style={styles.viewCartText}>View Cart</Text>
        </TouchableOpacity>
      </Animated.View>

      {/* Cart & Chat Modals */}
      <CartSheet visible={cartOpen} onClose={() => setCartOpen(false)} cartState={cartState} dispatch={dispatch} />
      <ChatSupport visible={chatOpen} onClose={() => setChatOpen(false)} />

      {/* Floating Chat Shortcut (redundant UX affordance) */}
      {!chatOpen && (
        <TouchableOpacity accessibilityLabel="Open chat support" onPress={() => setChatOpen(true)} style={styles.fabChat}>
          <Text style={styles.fabChatText}>Need help?</Text>
        </TouchableOpacity>
      )}
    </SafeAreaView>
  );
}

/***********************
 * Styles (kept simple and performant)
 ***********************/
const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0b0b0c' },

  topBar: {
    height: 56,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#0b0b0c',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowRadius: 8,
    elevation: 8,
  },
  brand: { color: '#fff', fontSize: 20, fontWeight: '800', letterSpacing: 0.3 },
  topBarRight: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  iconBtn: { padding: 8, marginLeft: 4 },
  iconBtnText: { fontSize: 20 },
  badge: {
    position: 'absolute',
    top: 0,
    right: 0,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: '#ff3b30',
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { color: '#fff', fontSize: 11, fontWeight: '700' },

  card: {
    height: CARD_H,
    width: width - CARD_SPACING * 2,
    borderRadius: 20,
    backgroundColor: '#131316',
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#1f1f24',
  },
  imageWrap: { height: IMG_H, backgroundColor: '#0e0e10' },
  image: { width: '100%', height: '100%' },
  outBadge: {
    position: 'absolute',
    top: 12,
    right: 12,
    backgroundColor: '#2a2a2f',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#3a3a40',
  },
  outText: { color: '#aaa', fontSize: 11, fontWeight: '700' },

  meta: { flex: 1, padding: 14 },
  title: { color: '#fff', fontSize: 16, fontWeight: '800' },
  desc: { color: '#bdbdc7', fontSize: 12, marginTop: 6 },
  price: { color: '#fff', fontSize: 16, fontWeight: '800', marginTop: 10 },

  ctaRow: { flexDirection: 'row', alignItems: 'center', marginTop: 12 },
  addBtn: {
    backgroundColor: '#4f46e5',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 12,
  },
  addBtnText: { color: '#fff', fontWeight: '700' },

  qtyPill: {
    flexDirection: 'row', alignItems: 'center', marginLeft: 10,
    backgroundColor: '#1a1a20', borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth, borderColor: '#2a2a33',
  },
  qtyBtn: { paddingHorizontal: 12, paddingVertical: 6 },
  qtyBtnMini: { paddingHorizontal: 10, paddingVertical: 6, backgroundColor: '#1a1a20', borderRadius: 10, marginHorizontal: 4 },
  qtyBtnText: { color: '#fff', fontSize: 16, fontWeight: '800' },
  qtyText: { color: '#fff', fontSize: 14, fontWeight: '700', paddingHorizontal: 6 },

  totalBar: {
    position: 'absolute',
    left: 16,
    right: 16,
    bottom: 16,
    backgroundColor: '#17171b',
    borderRadius: 16,
    padding: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#25252b',
  },
  totalText: { color: '#d7d7e0', fontSize: 14 },
  viewCartBtn: { backgroundColor: '#4f46e5', paddingHorizontal: 14, paddingVertical: 10, borderRadius: 12 },
  viewCartText: { color: '#fff', fontWeight: '800' },

  fabChat: {
    position: 'absolute',
    right: 16,
    bottom: 84,
    backgroundColor: '#2a2a30',
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#3a3a42',
  },
  fabChatText: { color: '#fff', fontWeight: '700' },

  sheetBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'flex-end' },
  sheet: {
    maxHeight: '65%',
    backgroundColor: '#121215',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingBottom: 20,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#24242a',
  },
  sheetHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingTop: 12, paddingBottom: 8 },
  sheetTitle: { color: '#fff', fontSize: 16, fontWeight: '800' },
  sheetClose: { color: '#9aa0a6', fontWeight: '700' },
  emptyBox: { padding: 24, alignItems: 'center' },
  emptyText: { color: '#9aa0a6' },

  cartRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#1f1f24' },
  cartName: { color: '#fff', fontWeight: '700' },
  cartPrice: { color: '#bdbdc7', marginTop: 2, fontSize: 12 },
  cartQtyRow: { flexDirection: 'row', alignItems: 'center', marginHorizontal: 10 },
  cartQtyVal: { color: '#fff', width: 24, textAlign: 'center', fontWeight: '700' },
  removePill: { backgroundColor: '#23232a', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 12, marginLeft: 'auto' },
  removePillText: { color: '#c94b4b', fontWeight: '700' },

  checkoutRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingTop: 12 },
  checkoutLabel: { color: '#9aa0a6', fontSize: 12 },
  checkoutTotal: { color: '#fff', fontSize: 18, fontWeight: '800' },
  payBtn: { backgroundColor: '#22c55e', paddingHorizontal: 16, paddingVertical: 12, borderRadius: 12 },
  payBtnText: { color: '#0b0b0c', fontWeight: '900' },

  chatWrap: { flex: 1, backgroundColor: '#0b0b0c' },
  chatHeader: { height: 56, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, backgroundColor: '#121215', borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#24242a' },
  chatTitle: { color: '#fff', fontSize: 16, fontWeight: '800' },
  chatClose: { color: '#9aa0a6', fontWeight: '700' },
  bubble: { maxWidth: '80%', paddingHorizontal: 12, paddingVertical: 10, borderRadius: 16, marginBottom: 10 },
  bubbleYou: { alignSelf: 'flex-end', backgroundColor: '#4f46e5', borderBottomRightRadius: 4 },
  bubbleBot: { alignSelf: 'flex-start', backgroundColor: '#1a1a20', borderBottomLeftRadius: 4, borderWidth: StyleSheet.hairlineWidth, borderColor: '#2a2a33' },
  bubbleText: { fontSize: 14 },
  bubbleTextYou: { color: '#fff' },
  bubbleTextBot: { color: '#d7d7e0' },
  typing: { color: '#9aa0a6', paddingHorizontal: 16, marginBottom: 8 },
  chatInputRow: { flexDirection: 'row', alignItems: 'center', padding: 12, gap: 8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: '#24242a' },
  chatInput: { flex: 1, backgroundColor: '#17171b', borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, color: '#fff' },
  chatSend: { backgroundColor: '#4f46e5', paddingHorizontal: 16, paddingVertical: 10, borderRadius: 12 },
  chatSendText: { color: '#fff', fontWeight: '800' },
});
